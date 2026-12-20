import { validateCustomCategory } from '../constants/categories';
import { notifyEntriesChanged } from '../utils/dbEvents';
import {
  currencyScale,
  entryMinorUnits,
  legacyCurrency,
  minorUnitsToDecimal,
} from '../utils/money';
import { initDB } from './sqlite';
import { atomic, getAllAsync, getFirstAsync, type DatabaseClient } from './sqliteClient';
import { acknowledge, validateVersion, type Ack, type MergeResult } from './syncState';

export type TransactionRow = {
  id: string;
  user_id: string;
  client_id?: string | null;
  // REAL is a compatibility projection only. New writes use exact decimal integers.
  amount: number;
  amount_minor?: string | null;
  amount_scale?: number | null;
  type: 'income' | 'expense';
  category?: string | null;
  category_id?: string | null;
  note?: string | null;
  currency: string;
  date: string;
  server_version: number;
  sync_status: number;
  need_sync?: number;
  created_at: string | number;
  updated_at: number;
  deleted_at?: string | null;
};

type Input = Pick<TransactionRow, 'id' | 'user_id'> & Partial<TransactionRow>;
export type RemoteTransaction = Omit<TransactionRow, 'amount' | 'sync_status'> & {
  amount?: number;
  sync_status?: number;
  amount_minor: string;
  amount_scale: number;
};

function requireOwner(userId: string) {
  if (!userId || userId.trim() !== userId) throw new Error('Local account required.');
}

const byIdSql = 'SELECT * FROM transactions WHERE user_id = ? AND id = ?';
const deleted = (row: TransactionRow) => row.deleted_at != null || row.sync_status === 2;

export async function getTransactionByLocalId(id: string, userId: string) {
  requireOwner(userId);
  await initDB();
  return getFirstAsync<TransactionRow>(byIdSql, [userId, id]);
}

export const getTransactionById = getTransactionByLocalId;

export async function getTransactionsByUser(userId: string) {
  requireOwner(userId);
  await initDB();
  return getAllAsync<TransactionRow>(
    `SELECT * FROM transactions WHERE user_id = ?
       AND deleted_at IS NULL AND sync_status IS NOT 2
     ORDER BY date DESC, updated_at DESC, id`,
    [userId]
  );
}

export async function getUnsyncedTransactions(userId: string) {
  requireOwner(userId);
  await initDB();
  // Older versions used only sync_status=0. Synced tombstones must stay out.
  return getAllAsync<TransactionRow>(
    `SELECT * FROM transactions WHERE user_id = ? AND (need_sync = 1 OR sync_status = 0)
     ORDER BY updated_at, id`,
    [userId]
  );
}

function exactAmount(input: Input, currency: string, remote = false) {
  const scale = currencyScale(currency);
  if (input.amount_minor == null) {
    if (remote || input.amount_scale != null || !Number.isFinite(input.amount)) {
      throw new Error('Missing exact amount.');
    }
  } else if (
    typeof input.amount_minor !== 'string' ||
    !/^(?:0|[1-9]\d{0,25})$/.test(input.amount_minor)
  ) {
    throw new Error('Invalid minor units.');
  }
  const units = entryMinorUnits({ ...input, currency });
  if (
    (!remote && units === 0n) ||
    units.toString().length > 26 ||
    (input.amount_minor == null && units > BigInt(Number.MAX_SAFE_INTEGER))
  ) {
    throw new Error('Enter an exact amount within the ledger limit.');
  }
  const amount = Number(minorUnitsToDecimal(units, scale));
  if (input.amount != null && input.amount !== amount) {
    throw new Error('Conflicting amount fields.');
  }
  return { currency, amount, amount_minor: units.toString(), amount_scale: scale };
}

function validateFields(row: TransactionRow) {
  if (!row.id || (row.type !== 'income' && row.type !== 'expense')) {
    throw new Error('Invalid transaction.');
  }
  for (const [value, max] of [
    [row.category, 512],
    [row.note, 8192],
    [row.category_id, 256],
  ] as const) {
    if (value != null && (typeof value !== 'string' || value.length > max || value.includes('\0')))
      throw new Error('Invalid transaction text.');
  }
  if (typeof row.date !== 'string' || !Number.isFinite(Date.parse(row.date))) {
    throw new Error('Invalid transaction date.');
  }
}

// Only an explicit, active choice can link a new transaction. Renaming or
// archiving a category must not rewrite the label on an existing transaction.
async function localCategory(db: DatabaseClient, input: Input, old?: TransactionRow) {
  const type = input.type ?? old?.type;
  const sameLabel = input.category === undefined || input.category === old?.category;
  const id = input.category_id === undefined && sameLabel ? old?.category_id : input.category_id;
  if (old && id != null && id === old.category_id && old.type === type) {
    return { category_id: id, category: old.category };
  }
  if (id != null) {
    const choice = await db.getFirstAsync<{ name: string }>(
      `SELECT name FROM finance_categories
       WHERE user_id = ? AND id = ? AND type = ? AND archived_at IS NULL`,
      [input.user_id, id, type ?? null]
    );
    if (!choice) throw new Error('Choose an active category for this transaction type.');
    return { category_id: id, category: choice.name };
  }
  const name = input.category === undefined ? old?.category : input.category;
  return {
    category_id: null,
    category: name != null && !sameLabel ? validateCustomCategory(name) : (name ?? null),
  };
}

// INSERT never replaces a colliding primary key, even for an unrelated account.
// Both local changes and pulls use a single owner-scoped write inside atomic().
async function store(db: DatabaseClient, row: TransactionRow, update: boolean) {
  const values = [
    row.amount,
    row.amount_minor ?? null,
    row.amount_scale ?? null,
    row.currency,
    row.type,
    row.category ?? null,
    row.category_id ?? null,
    row.note ?? null,
    row.date,
    row.updated_at,
    row.deleted_at ?? null,
    row.server_version,
    row.sync_status,
    row.need_sync ?? 0,
    row.user_id,
    row.id,
  ];
  if (update) {
    return db.runAsync(
      `UPDATE transactions SET
         amount=?, amount_minor=?, amount_scale=?, currency=?, type=?, category=?, category_id=?,
         note=?, date=?, updated_at=?, deleted_at=?, server_version=?, sync_status=?, need_sync=?
       WHERE user_id=? AND id=?`,
      values
    );
  }
  return db.runAsync(
    `INSERT INTO transactions (
      amount, amount_minor, amount_scale, currency, type, category, category_id, note, date,
      updated_at, deleted_at, server_version, sync_status, need_sync, user_id, id, client_id, created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
    [...values, row.client_id ?? null, row.created_at]
  );
}

export async function addTransaction(input: Input): Promise<TransactionRow> {
  requireOwner(input.user_id);
  await initDB();
  const row = await atomic(async (db) => {
    const now = Date.now();
    const iso = new Date(now).toISOString();
    if (!input.type || !input.currency) throw new Error('Select a type and currency.');
    const created: TransactionRow = {
      id: input.id,
      user_id: input.user_id,
      client_id: input.client_id ?? null,
      type: input.type,
      ...exactAmount(input, legacyCurrency(input.currency)),
      ...(await localCategory(db, input)),
      note: input.note ?? null,
      date: input.date ?? iso,
      created_at: iso,
      updated_at: now,
      deleted_at: null,
      server_version: 0,
      sync_status: 0,
      need_sync: 1,
    };
    validateFields(created);
    if (!(await store(db, created, false)).changes) throw new Error('Duplicate transaction.');
    return created;
  });
  notifyEntriesChanged();
  return row;
}

function nextTimestamp(previous: number) {
  // A few historical schemas stored ISO strings despite INTEGER affinity.
  const time = typeof previous === 'number' ? previous : Date.parse(previous);
  return Number.isSafeInteger(time) ? Math.max(Date.now(), time + 1) : Date.now();
}

export async function updateTransaction(input: Input): Promise<TransactionRow> {
  requireOwner(input.user_id);
  await initDB();
  const row = await atomic(async (db) => {
    const old = await db.getFirstAsync<TransactionRow>(byIdSql, [input.user_id, input.id]);
    if (!old) throw new Error('Transaction not found.');
    if (deleted(old)) throw new Error('Cannot edit a deleted transaction.');
    if (input.updated_at != null && input.updated_at !== old.updated_at) {
      throw new Error('Transaction changed. Refresh before editing.');
    }
    const currency = legacyCurrency(input.currency ?? old.currency);
    const currencyChanged = currency !== legacyCurrency(old.currency);
    const hasAmount = input.amount != null || input.amount_minor != null;
    if (currencyChanged && !hasAmount) throw new Error('Enter an amount in the selected currency.');
    // A partial metadata edit never round-trips an exact amount through REAL.
    const moneyChanged =
      currencyChanged ||
      input.amount_minor != null ||
      (input.amount != null && input.amount !== old.amount);
    const updated: TransactionRow = {
      ...old,
      ...(moneyChanged ? exactAmount(input, currency) : {}),
      ...(await localCategory(db, input, old)),
      type: input.type ?? old.type,
      note: input.note === undefined ? old.note : input.note,
      date: input.date ?? old.date,
      updated_at: nextTimestamp(old.updated_at),
      sync_status: 0,
      need_sync: 1,
    };
    validateFields(updated);
    await store(db, updated, true);
    return updated;
  });
  notifyEntriesChanged();
  return row;
}

export async function deleteTransaction(id: string, userId: string) {
  requireOwner(userId);
  await initDB();
  const changed = await atomic(async (db) => {
    const old = await db.getFirstAsync<TransactionRow>(byIdSql, [userId, id]);
    if (!old) throw new Error('Transaction not found.');
    if (deleted(old)) return false;
    const now = nextTimestamp(old.updated_at);
    await db.runAsync(
      `UPDATE transactions SET deleted_at=?, updated_at=?, sync_status=2, need_sync=1
       WHERE user_id=? AND id=?`,
      [new Date(now).toISOString(), now, userId, id]
    );
    return true;
  });
  if (changed) notifyEntriesChanged();
  return true;
}

export function acknowledgeTransaction(local: TransactionRow, ack: Ack) {
  return acknowledge('transactions', local, ack);
}

export async function upsertTransactionFromRemote(
  input: RemoteTransaction,
  opts?: { notify?: boolean }
): Promise<MergeResult> {
  requireOwner(input.user_id);
  validateVersion(input);
  if (
    !input.currency ||
    typeof input.created_at !== 'string' ||
    !Number.isFinite(Date.parse(input.created_at)) ||
    (input.deleted_at != null && !Number.isFinite(Date.parse(input.deleted_at)))
  ) {
    throw new Error('Invalid remote transaction.');
  }
  const row: TransactionRow = {
    ...input,
    ...exactAmount(input, legacyCurrency(input.currency), true),
    sync_status: input.deleted_at != null ? 2 : 1,
    need_sync: 0,
  };
  validateFields(row);
  await initDB();
  const result = await atomic<MergeResult>(async (db) => {
    const old = await db.getFirstAsync<TransactionRow>(byIdSql, [row.user_id, row.id]);
    if (old) {
      const version = old.server_version ?? 0;
      if (row.server_version < version) return 'unchanged';
      if (old.need_sync === 1 || old.sync_status === 0) {
        return row.server_version === version ? 'unchanged' : 'conflict';
      }
      if (deleted(old) && !deleted(row)) return 'conflict';
      if (row.server_version === version) {
        // An initial historical pull may supply exact amounts at the same
        // version. Only add metadata when the compatibility value agrees.
        if (
          old.amount_minor == null &&
          old.amount === row.amount &&
          legacyCurrency(old.currency) === row.currency &&
          old.type === row.type
        ) {
          await db.runAsync(
            'UPDATE transactions SET amount_minor=?, amount_scale=? WHERE user_id=? AND id=?',
            [row.amount_minor ?? null, row.amount_scale ?? null, row.user_id, row.id]
          );
          return 'applied';
        }
        return 'unchanged';
      }
    }
    // A newer category edit can put its row on a later pull page. Keep the
    // server's historical label and ID intact until that page arrives.
    const written = await store(db, row, !!old);
    return written.changes ? 'applied' : 'conflict';
  });
  if (result === 'applied' && opts?.notify) notifyEntriesChanged();
  return result;
}
