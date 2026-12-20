import sqliteClient, { atomic, runAsync, getAllAsync } from './sqliteClient';
import { runMigrations } from './migrations';

let initPromise: Promise<void> | null = null;

// Reads and writes share startup, including requests racing the first render.
// A failed migration rejects the request and can be retried on the next call.
export function initDB(): Promise<void> {
  initPromise ??= runMigrations().catch((error) => {
    initPromise = null;
    throw error;
  });
  return initPromise;
}

export const ensureLocalSchemaUpgrades = initDB;

export async function executeSqlAsync(sql: string, params: any[] = []) {
  await initDB();
  const isSelect = /^\s*(SELECT|PRAGMA)\b/i.test(sql);
  const rows = isSelect ? await getAllAsync(sql, params) : [];
  const write = isSelect ? null : await runAsync(sql, params);
  const result = {
    rows: { length: rows.length, item: (i: number) => rows[i], _array: rows },
    rowsAffected: write?.changes ?? 0,
    insertId: write?.lastInsertRowId ?? null,
  };
  return [null, result] as const;
}

// Only for explicit deletion of one account. Signing out must keep unsynced
// records and the Clerk-to-local mapping so the next login can recover them.
export async function wipeLocalData(userId: string): Promise<void> {
  if (!userId) throw new Error('Local account required.');
  await initDB();
  await atomic(async (db) => {
    await db.runAsync('DELETE FROM transactions WHERE user_id = ?', [userId]);
    await db.runAsync('DELETE FROM categories WHERE user_id = ?', [userId]);
    await db.runAsync('DELETE FROM finance_categories WHERE user_id = ?', [userId]);
    await db.runAsync('DELETE FROM meta WHERE key = ?', ['category_seed:' + userId]);
    await db.runAsync('DELETE FROM local_owners WHERE user_id = ?', [userId]);
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(local_entries)');
    if (columns.some((column) => column.name === 'user_id')) {
      await db.runAsync('DELETE FROM local_entries WHERE user_id = ?', [userId]);
    }
  });
}

export default sqliteClient;
