import { clearSession, getOrCreateLocalOwner, getSession, setNoGuestMode } from '../db/session';
import { clearTokenCache } from '../utils/tokenCache';
import { setIsSigningOut } from '../utils/authBoundary';
import {
  resetBiometricSessionAll,
  resetBiometricSession,
  setBiometricEnabledSession,
} from '../utils/biometricSession';

export type HardSignOutDeps = {
  clerkSignOut: () => Promise<any>;
  navigateToAuth: () => void;
  beforeNavigate?: () => void | Promise<void>;
  onProgress?: (status: string) => void;
};

/**
 * HARD SECURITY BOUNDARY.
 * Order is mandatory:
 * 1) STOP EVERYTHING
 * 2) CLEAR AUTH SESSION
 * 3) CLEAR LOCAL STATE
 * 4) NAVIGATE
 */
export const performHardSignOut = async (deps: HardSignOutDeps) => {
  setIsSigningOut(true);
  const report = (msg: string) => {
    if (deps.onProgress) deps.onProgress(msg);
  };

  try {
    // 1) STOP EVERYTHING
    report('Stopping sync...');
    // Cancel sync, stop listeners/schedulers, clear debounced tasks.
    try {
      const sync = require('./syncManager');
      if (sync) {
        if (typeof sync.cancelSyncWork === 'function') sync.cancelSyncWork();
        if (typeof sync.stopSyncEngine === 'function') await sync.stopSyncEngine();
        else {
          if (typeof sync.stopAutoSyncListener === 'function') sync.stopAutoSyncListener();
          if (typeof sync.stopForegroundSyncScheduler === 'function')
            sync.stopForegroundSyncScheduler();
          if (typeof sync.stopBackgroundFetch === 'function') await sync.stopBackgroundFetch();
        }
      }
    } catch (e) {
      // best-effort
    }

    report('Signing out...');

    // Anchor a legacy device owner before clearing the only persisted session pointer.
    const session = await getSession();
    if (session?.clerk_id) await getOrCreateLocalOwner(session.clerk_id);
    await deps.clerkSignOut();
    await Promise.all([clearSession(true), clearTokenCache(), setNoGuestMode(true)]);

    // Clear only in-memory auth/UI state. The database, device preferences and
    // pending records must survive sign-out and be accessible only to their owner.
    resetBiometricSessionAll();
    resetBiometricSession();
    setBiometricEnabledSession(false);
    const { clearQueryCache } = require('../utils/queryClientHolder');
    await clearQueryCache();

    report('Finalizing...');

    // Notify UI
    try {
      const { notifyEntriesChanged } = require('../utils/dbEvents');
      notifyEntriesChanged();
    } catch (e) {}
    try {
      const { notifySessionChanged } = require('../utils/sessionEvents');
      await notifySessionChanged();
    } catch (e) {}

    // Give callers a chance to persist flags after session clear but before navigation.
    try {
      if (typeof deps.beforeNavigate === 'function') {
        await deps.beforeNavigate();
      }
    } catch (e) {
      // best-effort
    }

    // 4) NAVIGATE
    deps.navigateToAuth();
  } finally {
    // Keep this true only briefly; by this point Clerk should be signed out.
    // If something is still mid-flight, the App-level bridge also checks this.
    setTimeout(() => setIsSigningOut(false), 1500);
  }
};
