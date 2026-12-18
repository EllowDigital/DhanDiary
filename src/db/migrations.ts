import { atomic, type DatabaseClient } from './sqliteClient';

const versionKey = 'finance_sqlite_schema';
const columnDefinitions = {
  client_id: 'TEXT',
  category: 'TEXT',
  note: 'TEXT',
  date: 'TEXT',
  updated_at: 'INTEGER',
  currency: "TEXT DEFAULT 'INR'",
  created_at: 'TEXT',
  deleted_at: 'TEXT',
  server_version: 'INTEGER DEFAULT 0',
  sync_status: 'INTEGER DEFAULT 0',
  need_sync: 'INTEGER DEFAULT 0',
  category_id: 'TEXT',
  amount_minor: 'TEXT',
  amount_scale: 'INTEGER',
};

// The pre-transactions database (9a0867c) used local_entries, sometimes
// with multiple local IDs for one remote ID. Keep the source intact. Never
// guess which duplicate is authoritative or replace newer transactions.
async function importLegacyEntries(db: DatabaseClient) {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(local_entries)');
  const names = new Set(columns.map((column) => column.name));
  const required = [
    'local_id',
    'remote_id',
    'user_id',
    'type',
    'amount',
    'category',
    'note',
    'date',
    'currency',
    'created_at',
    'updated_at',
    'is_synced',
    'is_deleted',
    'need_sync',
  ];
  if (!required.every((name) => names.has(name))) return;

  await db.runAsync(`WITH originals AS (
    SELECT *, COALESCE(NULLIF(remote_id, ''), local_id) AS source_id
    FROM local_entries
  ), unambiguous AS (
    SELECT source_id FROM originals GROUP BY source_id HAVING COUNT(*) = 1
  )
  INSERT INTO transactions (
    id, user_id, client_id, amount, type, category, note, currency, date,
    created_at, updated_at, deleted_at, server_version, sync_status, need_sync
  )
  SELECT source_id, user_id, local_id, amount,
    CASE type WHEN 'in' THEN 'income' WHEN 'out' THEN 'expense' END,
    category, note, COALESCE(currency, 'INR'), COALESCE(date, created_at),
    created_at, updated_at, CASE WHEN is_deleted = 1 THEN updated_at END,
    ${names.has('server_version') ? 'COALESCE(server_version, 0)' : '0'},
    CASE WHEN is_deleted = 1 THEN 2 WHEN is_synced = 1 THEN 1 ELSE 0 END,
    CASE WHEN need_sync = 1 OR is_synced = 0 THEN 1 ELSE 0 END
  FROM originals o JOIN unambiguous USING(source_id)
  WHERE source_id <> '' AND type IN ('in', 'out')
    AND NOT EXISTS (
      SELECT 1 FROM transactions t
      WHERE t.id IN (o.source_id, o.local_id) OR (t.user_id = o.user_id AND t.client_id = o.local_id)
    )`);
}

async function expandFinanceSchema(db: DatabaseClient) {
  await db.runAsync(`CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, client_id TEXT,
    amount REAL NOT NULL, type TEXT NOT NULL CHECK(type IN ('income','expense')),
    category TEXT, note TEXT, currency TEXT NOT NULL DEFAULT 'INR', date TEXT NOT NULL,
    server_version INTEGER NOT NULL DEFAULT 0, sync_status INTEGER NOT NULL DEFAULT 0,
    need_sync INTEGER NOT NULL DEFAULT 0, created_at TEXT, updated_at INTEGER, deleted_at TEXT,
    category_id TEXT, amount_minor TEXT, amount_scale INTEGER
  )`);
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(transactions)');
  const names = new Set(columns.map((column) => column.name));
  if (!['id', 'user_id', 'type', 'amount'].every((name) => names.has(name))) {
    throw new Error('Unrecognized transaction schema. No changes were saved.');
  }
  // All identifiers and definitions are constants. Never normalize dates or
  // round old REAL amounts as a migration side effect.
  for (const [name, definition] of Object.entries(columnDefinitions)) {
    if (!names.has(name)) {
      await db.runAsync(`ALTER TABLE transactions ADD COLUMN ${name} ${definition}`);
    }
  }
  await db.runAsync(`CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, name TEXT,
    type TEXT, updated_at INTEGER, sync_status INTEGER DEFAULT 0
  )`);
  await db.runAsync(`CREATE TABLE IF NOT EXISTS local_owners (
    clerk_id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL UNIQUE
  )`);
  await db.runAsync(`CREATE TABLE IF NOT EXISTS finance_categories (
    user_id TEXT NOT NULL, id TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('income','expense')),
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
    name_key TEXT NOT NULL, icon TEXT, color TEXT, archived_at TEXT,
    created_at TEXT NOT NULL, updated_at INTEGER NOT NULL,
    server_version INTEGER NOT NULL DEFAULT 0, need_sync INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY(user_id,id), UNIQUE(user_id,type,name_key)
  )`);
  await db.runAsync(`CREATE INDEX IF NOT EXISTS transactions_client
    ON transactions(user_id, client_id)`);
  await importLegacyEntries(db);
  await db.runAsync(`CREATE INDEX IF NOT EXISTS transactions_active
    ON transactions(user_id, date DESC, updated_at DESC) WHERE deleted_at IS NULL`);
  await db.runAsync(`CREATE INDEX IF NOT EXISTS transactions_pending
    ON transactions(user_id, updated_at) WHERE need_sync = 1 OR sync_status = 0`);
  await db.runAsync(`CREATE INDEX IF NOT EXISTS categories_pending
    ON finance_categories(user_id, updated_at) WHERE need_sync = 1`);
}

const migrations = [expandFinanceSchema];

export async function runMigrations() {
  await atomic(async (db) => {
    await db.runAsync(
      'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT)'
    );
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', [
      versionKey,
    ]);
    const current = Number(row?.value ?? 0);
    if (!Number.isInteger(current) || current < 0 || current > migrations.length) {
      throw new Error('Unsupported local database version.');
    }
    for (let index = current; index < migrations.length; index++) {
      await migrations[index](db);
      await db.runAsync(
        `INSERT INTO meta(key,value) VALUES (?,?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [versionKey, String(index + 1)]
      );
    }
  });
}

export default { runMigrations };
