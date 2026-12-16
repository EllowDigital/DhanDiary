const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const draft = readFileSync(
  join(__dirname, '../docs/global-finance/sqlite-expand-draft.sql'),
  'utf8'
);

const fixture = () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE transactions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, amount REAL NOT NULL,
      type TEXT NOT NULL, category TEXT, currency TEXT, note TEXT, date TEXT,
      created_at TEXT, updated_at INTEGER, deleted_at TEXT, client_id TEXT,
      server_version INTEGER, sync_status INTEGER, need_sync INTEGER
    );
    INSERT INTO transactions VALUES
      ('a','owner-a',100.25,'income','Salary','INR','legacy','2026-01-01',
       '2026-01-01',1000,NULL,'client-a',8,1,0),
      ('b','owner-a',0.10,'expense','Travel','INR','pending','2026-01-02',
       '2026-01-02',2000,NULL,'client-b',0,0,1),
      ('c','owner-b',33.75,'expense','Other','INR','deleted','2026-01-03',
       '2026-01-03',3000,'2026-01-04','client-c',3,2,1);
  `);
  return db;
};

const rows = (db) => db.prepare('SELECT * FROM transactions ORDER BY id').all();
const db = fixture();
try {
  const before = rows(db);
  db.exec(draft);
  db.exec(draft);
  assert.deepEqual(rows(db), before);

  const insert = db.prepare(`INSERT INTO category_catalog_v1
    (id, user_id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`);
  insert.run('cat-a', 'owner-a', 'expense', 'Travel', '2026-01-01', 1000);
  insert.run('cat-b', 'owner-b', 'expense', 'Travel', '2026-01-01', 1000);
  assert.throws(() => insert.run('cat-c', 'owner-a', 'expense', ' travel ', '2026-01-01', 1000));
  db.prepare('UPDATE category_catalog_v1 SET archived_at = ? WHERE id = ?').run(
    '2026-01-04',
    'cat-a'
  );
  assert.deepEqual(rows(db), before);
} finally {
  db.close();
}

const failing = fixture();
try {
  const before = rows(failing);
  const broken = draft.replace('COMMIT;', 'INSERT INTO missing_table VALUES (1);\nCOMMIT;');
  assert.throws(() => failing.exec(broken));
  failing.exec('ROLLBACK;');
  assert.deepEqual(rows(failing), before);
  const tables = failing.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  assert.deepEqual(
    tables.map((table) => table.name),
    ['transactions']
  );
} finally {
  failing.close();
}

console.log('SQLite draft: replay, existing rows, pending/deleted records and rollback passed.');
