import { DatabaseSync } from 'node:sqlite';
import { initDB } from '../src/db/sqlite';
import { getOrCreateLocalOwner, getSession, saveSession } from '../src/db/session';
import { getTransactionsByUser, getUnsyncedTransactions } from '../src/db/transactions';
import { atomic } from '../src/db/sqliteClient';
import { performHardSignOut } from '../src/services/signOutFlow';
import { setIsSigningOut } from '../src/utils/authBoundary';

jest.unmock('../src/db/session');

const mockSqlite = new DatabaseSync(':memory:');
const mockStorage = new Map<string, string>();

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: () => ({
    runAsync: async (sql: string, params: any[] = []) => {
      const result = mockSqlite.prepare(sql).run(...params);
      return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
    },
    getAllAsync: async (sql: string, params: any[] = []) => mockSqlite.prepare(sql).all(...params),
    getFirstAsync: async (sql: string, params: any[] = []) =>
      mockSqlite.prepare(sql).get(...params) ?? null,
  }),
}));
jest.mock('../src/utils/AsyncStorageWrapper', () => ({
  getItem: async (key: string) => mockStorage.get(key) ?? null,
  setItem: async (key: string, value: string) => mockStorage.set(key, value),
  removeItem: async (key: string) => mockStorage.delete(key),
}));
jest.mock('../src/utils/tokenCache', () => ({ clearTokenCache: jest.fn() }));
jest.mock('../src/services/syncManager', () => ({ stopSyncEngine: jest.fn() }));

const first = '2bd11ff0-f193-49d7-a69a-0071ad15f56b';
const second = '665df591-fce6-4aa1-aa2d-bbd63547177a';
const fixtureSnapshot = () =>
  mockSqlite
    .prepare('SELECT id,user_id,amount,currency,need_sync,deleted_at FROM transactions ORDER BY id')
    .all();

beforeAll(() => {
  mockSqlite.exec(`
    CREATE TABLE transactions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL,
      amount REAL NOT NULL, currency TEXT NOT NULL, date TEXT NOT NULL, need_sync INTEGER,
      deleted_at TEXT, sync_status INTEGER);
    INSERT INTO transactions VALUES
      ('first-pending','${first}','expense',123.456,'INR','2026-01-02',1,NULL,0),
      ('first-tombstone','${first}','expense',50,'INR','2026-01-01',1,'2026-01-03',2),
      ('second-ledger','${second}','income',20.05,'USD','2026-01-03',0,NULL,1);
  `);
  mockStorage.set(
    'FALLBACK_SESSION',
    JSON.stringify({ id: first, clerk_id: 'user_first', name: 'First', email: '' })
  );
  mockStorage.set('finance_preferences_v1:user_first', '{"currency":"USD"}');
});

afterEach(() => {
  setIsSigningOut(false);
  jest.useRealTimers();
});
afterAll(() => mockSqlite.close());

test('upgrade, sign-out and account switch preserve pending records, retained history and owner preferences', async () => {
  jest.useFakeTimers();
  const before = fixtureSnapshot();
  await initDB();
  expect(fixtureSnapshot()).toEqual(before);
  expect(await getOrCreateLocalOwner('user_first')).toBe(first);

  const navigateToAuth = jest.fn();
  await performHardSignOut({ clerkSignOut: async () => {}, navigateToAuth });
  expect(navigateToAuth).toHaveBeenCalledTimes(1);
  expect(await getSession()).toBeNull();
  expect(mockStorage.get('finance_preferences_v1:user_first')).toBe('{"currency":"USD"}');
  expect(fixtureSnapshot()).toEqual(before);
  jest.advanceTimersByTime(1500);

  // An unrelated account must not inherit a UUID from the previously signed-in account.
  await saveSession(first, 'Other', '', null, null, 'user_other');
  const other = await getSession();
  expect(other?.id).not.toBe(first);
  expect(await getTransactionsByUser(other!.id)).toEqual([]);
  await saveSession('user_first', 'First', '', null, null, 'user_first');
  expect((await getSession())?.id).toBe(first);
  expect((await getTransactionsByUser(first)).map((row) => row.id)).toEqual(['first-pending']);
  expect((await getUnsyncedTransactions(first)).map((row) => row.id).sort()).toEqual([
    'first-pending',
    'first-tombstone',
  ]);
  expect(fixtureSnapshot()).toEqual(before);
});

test('an error inside the adapter rolls back on the same connection', async () => {
  const before = fixtureSnapshot();
  await expect(
    atomic(async (db) => {
      await db.runAsync('UPDATE transactions SET amount = 0');
      throw new Error('abort');
    })
  ).rejects.toThrow('abort');
  expect(fixtureSnapshot()).toEqual(before);
});

test('when Clerk sign-out fails, the active ledger remains intact', async () => {
  jest.useFakeTimers();
  const before = fixtureSnapshot();
  const navigateToAuth = jest.fn();
  await expect(
    performHardSignOut({
      clerkSignOut: async () => {
        throw new Error('offline');
      },
      navigateToAuth,
    })
  ).rejects.toThrow('offline');
  expect(navigateToAuth).not.toHaveBeenCalled();
  expect((await getSession())?.id).toBe(first);
  expect(fixtureSnapshot()).toEqual(before);
  jest.advanceTimersByTime(1500);
});
