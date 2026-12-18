import { executeSqlAsync } from './sqlite';

export type MergeResult = 'applied' | 'unchanged' | 'conflict';
export type Ack = { id: string; server_version: number; updated_at: number };
type Snapshot = Ack & { user_id: string };

export function validateVersion(row: Ack) {
  if (
    !row.id ||
    !Number.isSafeInteger(row.server_version) ||
    row.server_version < 0 ||
    !Number.isSafeInteger(row.updated_at)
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
  if (ack.id !== local.id || ack.server_version < Number(local.server_version ?? 0)) {
    throw new Error('Unexpected sync acknowledgement.');
  }
  const status =
    table === 'transactions'
      ? 'sync_status = CASE WHEN deleted_at IS NOT NULL OR sync_status = 2 THEN 2 ELSE 1 END,'
      : '';
  const [, result] = await executeSqlAsync(
    `UPDATE ${table} SET ${status} need_sync = 0, server_version = ?, updated_at = ?
     WHERE user_id = ? AND id = ? AND updated_at IS ? AND server_version IS ?`,
    [
      ack.server_version,
      ack.updated_at,
      local.user_id,
      local.id,
      local.updated_at,
      local.server_version,
    ]
  );
  if (result.rowsAffected) return true;
  await executeSqlAsync(
    `UPDATE ${table} SET server_version = ?
     WHERE user_id = ? AND id = ? AND server_version IS ? AND need_sync = 1`,
    [ack.server_version, local.user_id, local.id, local.server_version]
  );
  return false;
}
