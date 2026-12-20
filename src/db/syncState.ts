import { initDB } from './sqlite';
import { atomic } from './sqliteClient';

export type MergeResult = 'applied' | 'unchanged' | 'conflict';
export type Ack = { id: string; server_version: number; updated_at: number };
type Snapshot = Ack & { user_id: string };

export function validateVersion(row: Ack) {
  if (
    typeof row.id !== 'string' ||
    !row.id ||
    !Number.isSafeInteger(row.server_version) ||
    row.server_version < 0 ||
    !Number.isSafeInteger(row.updated_at) ||
    row.updated_at < 0
  ) {
    throw new Error('Invalid remote revision.');
  }
}

// A write made during the HTTP request must stay pending. In that case the
// acknowledgement advances only its base version for the next push.
export async function acknowledge(
  table: 'finance_categories' | 'transactions',
  local: Snapshot,
  ack: Ack
): Promise<boolean> {
  validateVersion(ack);
  if (
    !local.user_id ||
    ack.id !== local.id ||
    ack.server_version < Number(local.server_version ?? 0)
  ) {
    throw new Error('Unexpected sync acknowledgement.');
  }
  const status =
    table === 'transactions'
      ? 'sync_status = CASE WHEN deleted_at IS NOT NULL OR sync_status = 2 THEN 2 ELSE 1 END,'
      : '';
  const pending = table === 'transactions' ? '(need_sync = 1 OR sync_status = 0)' : 'need_sync = 1';
  const where = `user_id = ? AND id = ? AND server_version IS ? AND ${pending}`;
  const keys = [local.user_id, local.id, local.server_version];
  await initDB();
  return atomic(async (db) => {
    const result = await db.runAsync(
      `UPDATE ${table} SET ${status} need_sync = 0, server_version = ?, updated_at = ?
       WHERE ${where} AND updated_at IS ?`,
      [ack.server_version, ack.updated_at, ...keys, local.updated_at]
    );
    if (result.changes) return true;
    await db.runAsync(`UPDATE ${table} SET server_version = ? WHERE ${where}`, [
      ack.server_version,
      ...keys,
    ]);
    return false;
  });
}
