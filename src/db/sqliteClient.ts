import * as SQLite from 'expo-sqlite';

export type Row = Record<string, any>;
export interface RunResult {
  lastInsertRowId: number;
  changes: number;
}

export interface DatabaseClient {
  runAsync(sql: string, params?: SQLite.SQLiteBindValue[]): Promise<RunResult>;
  getAllAsync<T = Row>(sql: string, params?: SQLite.SQLiteBindValue[]): Promise<T[]>;
  getFirstAsync<T = Row>(sql: string, params?: SQLite.SQLiteBindValue[]): Promise<T | null>;
}

let database: SQLite.SQLiteDatabase | null = null;
let queued: Promise<void> = Promise.resolve();

// One connection. Serialize callers so unrelated reads or writes can never join
// another caller's transaction. Never replace a failed connection with a mock.
function enqueue<T>(task: (db: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const next = queued.then(async () => {
    database ??= SQLite.openDatabaseSync('dhandiary.db');
    try {
      return await task(database);
    } catch (error) {
      // Retry on the next call, never replay a single statement on a different
      // connection halfway through a migration or after an ambiguous commit.
      if (/already released|cannot use shared object|NativeDatabase/i.test(String(error))) {
        database = null;
      }
      throw error;
    }
  });
  queued = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function atomic<T>(work: (db: DatabaseClient) => Promise<T>): Promise<T> {
  return enqueue(async (db) => {
    await db.runAsync('BEGIN IMMEDIATE');
    try {
      const result = await work({
        runAsync: (sql, params = []) => db.runAsync(sql, params),
        getAllAsync: <T = Row>(sql: string, params: SQLite.SQLiteBindValue[] = []) =>
          db.getAllAsync<T>(sql, params),
        getFirstAsync: <T = Row>(sql: string, params: SQLite.SQLiteBindValue[] = []) =>
          db.getFirstAsync<T>(sql, params),
      });
      await db.runAsync('COMMIT');
      return result;
    } catch (error) {
      try {
        await db.runAsync('ROLLBACK');
      } catch {
        database = null;
      }
      throw error;
    }
  });
}

export const runAsync = (sql: string, params: SQLite.SQLiteBindValue[] = []) =>
  enqueue((db) => db.runAsync(sql, params));
export const getAllAsync = <T = Row>(sql: string, params: SQLite.SQLiteBindValue[] = []) =>
  enqueue((db) => db.getAllAsync<T>(sql, params));
export const getFirstAsync = <T = Row>(sql: string, params: SQLite.SQLiteBindValue[] = []) =>
  enqueue((db) => db.getFirstAsync<T>(sql, params));

export default { runAsync, getAllAsync, getFirstAsync };
