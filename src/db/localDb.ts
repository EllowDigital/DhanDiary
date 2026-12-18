// Compatibility shims for retired online-only services.
import AsyncStorage from '../utils/AsyncStorageWrapper';
import * as session from './session';

export const init = async (..._args: any[]): Promise<void> => {
  // noop — actual init happens via src/db/sqlite.initDB
  return;
};

export const isDbOperational = async () => true;
export const getDb = async () => null;

export const addLocalEntry = async (..._args: any[]) => null;
export const getEntries = async (..._args: any[]): Promise<any[]> => [];
export const updateLocalEntry = async (..._args: any[]) => null;
export const markEntryDeleted = async (..._args: any[]) => null;
export const markEntrySynced = async (..._args: any[]) => null;
export const getEntryByLocalId = async (..._args: any[]): Promise<any | null> => null;
export const getLocalByRemoteId = async (..._args: any[]): Promise<any | null> => null;
export const upsertLocalFromRemote = async (..._args: any[]) => null;
export const getLocalByClientId = async (..._args: any[]): Promise<any | null> => null;
export const getUnsyncedEntries = async (..._args: any[]): Promise<any[]> => [];

// eslint-disable-next-line require-yield
export const fetchEntriesGenerator = async function* (..._args: any[]) {
  return;
};

// Legacy summaries have no currency dimension. Signal callers to read the ledger.
export const getSummary = async (..._args: any[]): Promise<any | null> => null;
export const getSummaries = async (..._args: any[]): Promise<any[] | null> => null;
export const addPendingProfileUpdate = async (..._args: any[]) => {
  return null;
};
export const getPendingProfileUpdates = async (..._args: any[]): Promise<any[]> => [];
export const markPendingProfileProcessed = async (..._args: any[]) => {
  return null;
};

export const queueRemoteRow = async (..._args: any[]) => {
  // disabled: do not persist remote rows in AsyncStorage
  return null;
};
export const getQueuedRemoteRows = async (..._args: any[]) => [];
export const removeQueuedRemoteRow = async (..._args: any[]) => {
  return null;
};
export const flushQueuedRemoteRows = async (..._args: any[]) => {
  return { processed: 0 };
};
export const queueLocalRemoteMapping = async (..._args: any[]) => {
  return null;
};
export const getQueuedLocalRemoteMappings = async (..._args: any[]) => [];
export const removeQueuedLocalRemoteMapping = async (..._args: any[]) => {
  return null;
};
export const flushQueuedLocalRemoteMappings = async (..._args: any[]) => {
  return { processed: 0 };
};

export const flushFallbackLocalEntries = async (..._args: any[]) => ({ processed: 0 });

export const clearAllData = async (..._args: any[]) => {
  try {
    // Clear persisted session and storage keys
    await session.clearSession();
    try {
      await AsyncStorage.clear();
    } catch (e) {}
    // Also set no-guest to prevent auto guest creation after a full clear
    try {
      await session.setNoGuestMode(true);
    } catch (e) {}
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e };
  }
};

// The legacy logout path invokes this without an explicit account. It may
// revoke a session, but must never destroy offline data for any account.
export const wipeLocalDatabase = async () => {
  await session.clearSession();
  await session.setNoGuestMode(true);
  return { ok: true };
};
// Provide compat exports for session helpers (redirect to session module)
export const getSession = session.getSession;
export const saveSession = session.saveSession;
export const clearSession = session.clearSession;

export const deleteLocalEntry = async (..._args: any[]) => {
  return null;
};

export default {
  init,
  getDb,
  addLocalEntry,
  getEntries,
  updateLocalEntry,
  markEntryDeleted,
  markEntrySynced,
  getEntryByLocalId,
  getLocalByRemoteId,
  upsertLocalFromRemote,
  getUnsyncedEntries,
  fetchEntriesGenerator,
  getSummary,
  addPendingProfileUpdate,
  getPendingProfileUpdates,
  markPendingProfileProcessed,
  queueRemoteRow,
  getQueuedRemoteRows,
  removeQueuedRemoteRow,
  queueLocalRemoteMapping,
  getQueuedLocalRemoteMappings,
  removeQueuedLocalRemoteMapping,
  flushQueuedRemoteRows,
  flushQueuedLocalRemoteMappings,
  flushFallbackLocalEntries,
  clearAllData,
  wipeLocalDatabase,
  isDbOperational,
  getSession,
  saveSession,
  clearSession,
  deleteLocalEntry,
};

