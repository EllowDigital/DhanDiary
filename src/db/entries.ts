import type { TransactionRow } from './transactions';

export type LocalEntry = {
  local_id: string;
  remote_id?: string | null;
  user_id: string;
  type: 'income' | 'expense' | 'in' | 'out';
  amount: number;
  amount_minor?: string | null;
  amount_scale?: number | null;
  currency: string;
  category?: string | null;
  category_id?: string | null;
  note?: string | null;
  date?: string | null;
  created_at?: string | number | null;
  updated_at?: string | number | null;
  deleted_at?: string | null;
  server_version?: number;
  sync_status?: number;
  need_sync?: number;
  is_synced?: boolean;
  is_deleted?: boolean;
};

// Older layouts used both Unix seconds and milliseconds. Never substitute
// today's date for a missing or unparseable value.
export function dateAsIso(value: string | number | null | undefined): string | null {
  if (value == null || value === '') return null;
  const raw = String(value);
  const time = /^\d+$/.test(raw)
    ? Number(raw) * (raw.length === 10 ? 1000 : 1)
    : Date.parse(raw);
  const date = new Date(time);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function toLocalEntry(row: TransactionRow): LocalEntry {
  const { id, ...entry } = row;
  const synced = row.sync_status === 1 && !row.need_sync;
  return {
    ...entry,
    local_id: id,
    remote_id: synced || row.server_version > 0 ? id : null,
    currency: row.currency ?? 'INR',
    date: dateAsIso(row.date) ?? dateAsIso(row.created_at),
    created_at: dateAsIso(row.created_at),
    is_synced: synced,
    is_deleted: row.deleted_at != null || row.sync_status === 2,
  };
}
