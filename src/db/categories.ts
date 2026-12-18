import { ALLOWED_CATEGORIES, validateCustomCategory } from '../constants/categories';
import { uuidv4 } from '../utils/uuid';
import { initDB } from './sqlite';
import { atomic, getAllAsync, type DatabaseClient } from './sqliteClient';
import { acknowledge, validateVersion, type Ack, type MergeResult } from './syncState';

type CategoryType = 'income' | 'expense';
export interface CategoryRow {
  id: string;
  user_id: string;
  type: CategoryType;
  name: string;
  icon: string | null;
  color: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: number;
  server_version: number;
  need_sync: number;
}
type CategoryInput = Pick<CategoryRow, 'user_id' | 'name' | 'type'> & Partial<CategoryRow>;

const key = (name: string) => name.trim().normalize('NFC').toLowerCase();
const seedId = (type: CategoryType, name: string) => 'legacy:' + type + ':' + key(name);
const table = 'finance_categories';

function validate(row: CategoryRow) {
  if (
    !row.user_id ||
    !row.id ||
    row.id.length > 150 ||
    (row.type !== 'income' && row.type !== 'expense')
  ) {
    throw new Error('Invalid category.');
  }
  validateCustomCategory(row.name);
  if (row.icon != null && !/^[a-z0-9-]{1,64}$/.test(row.icon)) throw new Error('Invalid icon.');
  if (row.color != null && !/^#[0-9a-f]{6}$/i.test(row.color)) throw new Error('Invalid color.');
  if (row.archived_at != null && !Number.isFinite(Date.parse(row.archived_at))) {
    throw new Error('Invalid archive date.');
  }
}

async function store(db: DatabaseClient, row: CategoryRow) {
  await db.runAsync(
    `INSERT INTO finance_categories (
       user_id,id,type,name,name_key,icon,color,archived_at,created_at,updated_at,server_version,need_sync
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id,id) DO UPDATE SET
       name=excluded.name, name_key=excluded.name_key, icon=excluded.icon, color=excluded.color,
       archived_at=excluded.archived_at, updated_at=excluded.updated_at,
       server_version=excluded.server_version, need_sync=excluded.need_sync`,
    [
      row.user_id,
      row.id,
      row.type,
      row.name,
      key(row.name),
      row.icon,
      row.color,
      row.archived_at,
      row.created_at,
      row.updated_at,
      row.server_version,
      row.need_sync,
    ]
  );
}

// Import choices once, per local account. Unrecognized historical labels stay
// untouched in transactions. Do not infer historical category references by name.
export async function seedCategories(userId: string, names: readonly string[] = []) {
  if (!userId) throw new Error('Sign in to manage categories.');
  await initDB();
  await atomic(async (db) => {
    const seedKey = 'category_seed:' + userId;
    if (await db.getFirstAsync('SELECT value FROM meta WHERE key = ?', [seedKey])) return;
    const labels = await db.getAllAsync<{ type: CategoryType; name: string }>(
      `SELECT type,name FROM categories WHERE user_id = ? AND name IS NOT NULL
       UNION SELECT type,category FROM transactions WHERE user_id = ? AND category IS NOT NULL`,
      [userId, userId]
    );
    const now = Date.now();
    const iso = new Date(now).toISOString();
    const seen = new Set<string>();
    for (const type of ['income', 'expense'] as const) {
      const saved = labels.filter((item) => item.type === type).map((item) => item.name);
      for (const label of [...ALLOWED_CATEGORIES, ...names, ...saved]) {
        let name: string;
        try {
          name = validateCustomCategory(label.normalize('NFC'));
        } catch {
          // Invalid old labels remain visible on their original transactions.
          continue;
        }
        const id = seedId(type, name);
        if (seen.has(id)) continue;
        seen.add(id);
        // A pull may have arrived first, including archived or renamed defaults.
        await db.runAsync(
          `INSERT INTO finance_categories
            (user_id,id,type,name,name_key,created_at,updated_at)
           VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
          [userId, id, type, name, key(name), iso, now]
        );
      }
    }
    await db.runAsync("INSERT INTO meta(key,value) VALUES (?, '1')", [seedKey]);
  });
}

export async function getCategories(userId: string) {
  await initDB();
  return getAllAsync<CategoryRow>(
    'SELECT * FROM finance_categories WHERE user_id = ? ORDER BY type, name_key',
    [userId]
  );
}

export async function getUnsyncedCategories(userId: string) {
  await initDB();
  return getAllAsync<CategoryRow>(
    'SELECT * FROM finance_categories WHERE user_id = ? AND need_sync = 1 ORDER BY updated_at, id',
    [userId]
  );
}

const byId = (db: DatabaseClient, userId: string, id: string) =>
  db.getFirstAsync<CategoryRow>('SELECT * FROM finance_categories WHERE user_id=? AND id=?', [
    userId,
    id,
  ]);

const duplicate = (db: DatabaseClient, row: CategoryRow) =>
  db.getFirstAsync(
    'SELECT id FROM finance_categories WHERE user_id=? AND type=? AND name_key=? AND id<>?',
    [row.user_id, row.type, key(row.name), row.id]
  );

export async function saveCategory(input: CategoryInput): Promise<CategoryRow> {
  await initDB();
  return atomic(async (db) => {
    const old = input.id ? await byId(db, input.user_id, input.id) : null;
    if (input.id && (!old || old.type !== input.type)) throw new Error('Category not found.');
    if (old && input.updated_at != null && input.updated_at !== old.updated_at) {
      throw new Error('Category changed. Refresh before editing.');
    }
    const now = Math.max(Date.now(), (old?.updated_at ?? 0) + 1);
    const row: CategoryRow = {
      id: old?.id ?? uuidv4(),
      user_id: input.user_id,
      type: input.type,
      name: validateCustomCategory(input.name.normalize('NFC')),
      icon: input.icon === undefined ? (old?.icon ?? null) : input.icon,
      color: input.color === undefined ? (old?.color ?? null) : input.color,
      archived_at: input.archived_at === undefined ? (old?.archived_at ?? null) : input.archived_at,
      created_at: old?.created_at ?? new Date(now).toISOString(),
      updated_at: now,
      server_version: old?.server_version ?? 0,
      need_sync: 1,
    };
    validate(row);
    if (await duplicate(db, row))
      throw new Error('A category with this name already exists, possibly archived.');
    await store(db, row);
    return row;
  });
}

export function acknowledgeCategory(local: CategoryRow, ack: Ack) {
  return acknowledge(table, local, ack);
}

export async function upsertCategoryFromRemote(row: CategoryRow): Promise<MergeResult> {
  validate(row);
  validateVersion(row);
  await initDB();
  return atomic(async (db) => {
    const old = await byId(db, row.user_id, row.id);
    if (old) {
      if (old.type !== row.type) return 'conflict';
      if (old.server_version > row.server_version) return 'unchanged';
      // A fresh device has the same deterministic defaults before its first
      // pull. Only pristine seeds may yield to renamed/archived remote choices.
      const seed =
        old.id === seedId(old.type, old.name) &&
        old.icon == null &&
        old.color == null &&
        old.archived_at == null &&
        (!old.need_sync ||
          (old.server_version === 0 && old.updated_at === Date.parse(old.created_at)));
      if (old.server_version === row.server_version && !seed) return 'unchanged';
      if (old.need_sync && !seed) return 'conflict';
    }
    if (await duplicate(db, row)) return 'conflict';
    await store(db, { ...row, need_sync: 0 });
    return 'applied';
  });
}
