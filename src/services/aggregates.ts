import dayjs from 'dayjs';
import { getTransactionsByUser } from '../db/transactions';
import { aggregateForRange, type AggregationOptions } from '../utils/asyncAggregator';
import { legacyCurrency } from '../utils/money';
import { reportDate, type ReportItem } from '../utils/report';

type OwnedItem = ReportItem & { user_id: string };

// Index the shared SQLite snapshot once. An entry's transaction date, not its
// last edit, determines both its chart bucket and its export period.
export function indexLedger(owner: string, entries: readonly OwnedItem[]) {
  if (!owner) throw new Error('No active account.');
  const months = new Set<string>();
  const currencies = new Set<string>();
  const labels = new Set<string>();
  const rows = [];
  let earliest = Infinity;
  let latest = -Infinity;
  for (const item of entries) {
    if (item.user_id !== owner) throw new Error('Account changed. Reload transactions.');
    if (item.deleted_at != null || item.sync_status === 2) continue;
    const date = reportDate(item.date ?? item.created_at);
    if (!date.isValid()) throw new Error('Invalid transaction date');
    const timestamp = date.valueOf();
    earliest = Math.min(earliest, timestamp);
    latest = Math.max(latest, timestamp);
    months.add(date.format('YYYY-MM'));
    const currency = legacyCurrency(item.currency);
    currencies.add(currency);
    labels.add(item.category || 'Uncategorized');
    rows.push({ item, timestamp, currency });
  }
  return {
    rows,
    months: [...months].sort().reverse(),
    currencies: [...currencies].sort(),
    labels: [...labels].sort((a, b) => a.localeCompare(b)),
    earliest: rows.length ? dayjs(earliest) : dayjs(),
    latest: rows.length ? dayjs(latest) : dayjs(),
  };
}

export type Ledger = ReturnType<typeof indexLedger>;

export function selectPeriod(
  ledger: Ledger,
  start?: dayjs.Dayjs,
  end?: dayjs.Dayjs,
  category?: string
) {
  const from = start?.startOf('day').valueOf() ?? -Infinity;
  const until = end?.endOf('day').valueOf() ?? Infinity;
  if (!(from <= until)) throw new Error('Invalid date range');
  const currencies = new Set<string>();
  const entries = [];
  for (const { item, timestamp, currency } of ledger.rows) {
    if (timestamp < from || timestamp > until) continue;
    if (category && (item.category || 'Uncategorized') !== category) continue;
    currencies.add(currency);
    entries.push(item);
  }
  return { entries, currencies: [...currencies].sort() };
}

// Legacy remote summaries collapse currencies, use floating-point amounts and
// miss offline writes. Keep existing callers on the same exact, local path.
export async function aggregateWithPreferSummary(
  userId: string | undefined,
  start: dayjs.Dayjs,
  end: dayjs.Dayjs,
  options: AggregationOptions & {
    entries?: readonly OwnedItem[];
    allowRemote?: boolean;
    cacheBuster?: string | number;
  } = {}
) {
  if (!userId) throw new Error('No active account.');
  if (options.signal?.aborted) throw new Error('Aborted');
  const entries = options.entries ?? (await getTransactionsByUser(userId));
  if (entries.some((row) => row.user_id !== userId))
    throw new Error('Account changed. Reload transactions.');
  return aggregateForRange(entries, start.startOf('day'), end.endOf('day'), options);
}
