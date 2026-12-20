import AsyncStorage from '../utils/AsyncStorageWrapper';
import { notifySessionChanged } from '../utils/sessionEvents';
import { isUuid, uuidv4 } from '../utils/uuid';
import { initDB } from './sqlite';
import { getFirstAsync, runAsync } from './sqliteClient';

export type Session = {
  id: string; // stable device-local UUID, independent of remote identity
  name: string;
  email: string;
  clerk_id?: string | null; // original Clerk id when available
  image?: string | null;
  imageUrl?: string | null;
} | null;

const KEY = 'FALLBACK_SESSION';
const NO_GUEST_KEY = 'NO_GUEST_MODE';
const ACCOUNT_DELETED_KEY = 'ACCOUNT_DELETED_AT';

export const getSession = async (): Promise<Session> => {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Session;
  } catch (e) {
    return null;
  }
};

// Only an exact provider subject can claim its own legacy local session.
// A name, email or arbitrary owner found in the ledger is never evidence.
export async function getOrCreateLocalOwner(clerkId: string): Promise<string> {
  if (!clerkId || clerkId.trim() !== clerkId) throw new Error('Sign in to open this ledger.');
  await initDB();
  const read = () =>
    getFirstAsync<{ user_id: string }>('SELECT user_id FROM local_owners WHERE clerk_id = ?', [
      clerkId,
    ]);
  const mapped = await read();
  if (mapped) return mapped.user_id;
  const session = await getSession();
  const owner = session?.clerk_id === clerkId && isUuid(session.id) ? session.id : uuidv4();
  // Concurrent requests for the same verified subject must converge. A UUID
  // already linked to another subject is a hard error, never a reassignment.
  await runAsync(
    'INSERT INTO local_owners(clerk_id,user_id) VALUES (?,?) ON CONFLICT(clerk_id) DO NOTHING',
    [clerkId, owner]
  );
  const result = await read();
  if (!result) throw new Error('Unable to open local account.');
  return result.user_id;
}

export const saveSession = async (
  id: string,
  name: string,
  email: string,
  image?: string | null,
  imageUrl?: string | null,
  clerkId?: string | null,
  isCurrent: () => boolean = () => true
) => {
  try {
    // Read existing session if present so we can preserve image fields when callers
    // don't supply them (many callers only pass id/name/email).
    let existing: any = null;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) existing = JSON.parse(raw);
    } catch (e) {}

    const subject = clerkId ?? (!isUuid(id) ? id : existing?.id === id ? existing.clerk_id : null);
    const owner = subject ? await getOrCreateLocalOwner(subject) : id;
    if (!isUuid(owner)) throw new Error('Invalid local account.');
    const payload: NonNullable<Session> = {
      id: owner,
      name: name || '',
      email: email || '',
      clerk_id: subject,
    };
    if (existing?.id !== owner) existing = null;

    // Determine resulting image fields:
    // - If caller provided `image`/`imageUrl` (including explicit null), use it.
    // - If caller omitted the parameter (undefined), preserve existing stored value when available.
    const finalImage = typeof image === 'undefined' ? (existing?.image ?? null) : image;
    const finalImageUrl = typeof imageUrl === 'undefined' ? (existing?.imageUrl ?? null) : imageUrl;

    if (finalImage) payload.image = finalImage;
    if (finalImageUrl) payload.imageUrl = finalImageUrl;

    if (!isCurrent()) return;
    await AsyncStorage.setItem(KEY, JSON.stringify(payload));
    try {
      notifySessionChanged();
    } catch (e) {}
  } catch (e) {
    throw new Error('Unable to save local session.', { cause: e });
  }
};

export const clearSession = async (strict = false) => {
  try {
    await AsyncStorage.removeItem(KEY);
    try {
      notifySessionChanged();
    } catch (e) {}
  } catch (e) {
    if (strict) throw e;
    console.warn('[Session] Failed to clear session', e);
  }
};

export const setNoGuestMode = async (noGuest: boolean) => {
  try {
    if (noGuest) {
      await AsyncStorage.setItem(NO_GUEST_KEY, '1');
    } else {
      await AsyncStorage.removeItem(NO_GUEST_KEY);
    }
  } catch (e) {
    console.warn('[Session] Failed to set no-guest mode', e);
  }
};

export const getNoGuestMode = async (): Promise<boolean> => {
  try {
    const v = await AsyncStorage.getItem(NO_GUEST_KEY);
    return v === '1';
  } catch (e) {
    return false;
  }
};

export const setAccountDeletedAt = async (isoTs: string | null) => {
  try {
    if (isoTs) await AsyncStorage.setItem(ACCOUNT_DELETED_KEY, isoTs);
    else await AsyncStorage.removeItem(ACCOUNT_DELETED_KEY);
    try {
      notifySessionChanged();
    } catch (e) {}
  } catch (e) {
    console.warn('[Session] Failed to set account deleted flag', e);
  }
};

export const getAccountDeletedAt = async (): Promise<string | null> => {
  try {
    const v = await AsyncStorage.getItem(ACCOUNT_DELETED_KEY);
    return v || null;
  } catch (e) {
    return null;
  }
};

export default {
  getSession,
  getOrCreateLocalOwner,
  saveSession,
  clearSession,
  setNoGuestMode,
  getNoGuestMode,
  setAccountDeletedAt,
  getAccountDeletedAt,
};
