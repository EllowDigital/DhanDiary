import dayjs from 'dayjs';
import type { LocalEntry } from '../db/entries';
import type { CategoryRow } from '../db/categories';
import { ensureCategory, FALLBACK_CATEGORY } from '../constants/categories';
import { isIncome, isExpense } from './transactionType';
import { currencyOf, formatLedgerAmount } from './financePreferences';
import { currencyScale, entryMinorUnits, minorUnitsToDecimal } from './money';

export type EntryTimeframe = 'all' | '7d' | '30d' | 'month';
export type EntrySortMode = 'recent' | 'amount';

export function accountEntries(owner: string, entries?: LocalEntry[]) {
  if (!owner || !entries || entries.some((item) => item.user_id !== owner)) return null;
  return entries.filter(
    (item) => !item.is_deleted && item.deleted_at == null && item.sync_status !== 2
  );
}

export function categoryIndex(owner: string, categories: readonly CategoryRow[]) {
  const index = new Map<string, CategoryRow>();
  for (const category of categories) {
    if (category.user_id === owner) index.set(category.id, category);
  }
  return index;
}

export function entryDateFormatter(locale: string) {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const timestamp = (value?: string | number | null) => {
  if (value == null || value === '') return NaN;
  if (typeof value === 'number' || /^-?\d+$/.test(value)) {
    const n = Number(value);
    return Math.abs(n) < 32_503_680_000 ? n * 1000 : n;
  }
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return dayjs(value).valueOf();
  return Date.parse(value);
};

export function entryTimestamp(entry: LocalEntry): number {
  const date = timestamp(entry.date);
  // Editing a note must never move a transaction into a different reporting period.
  return Number.isFinite(date) ? date : timestamp(entry.created_at);
}

export const selectEntriesByType = (
  entries: LocalEntry[] | undefined,
  type: LocalEntry['type']
): LocalEntry[] => {
  const matches = isIncome(type) ? isIncome : isExpense;
  return (entries ?? []).filter((entry) => matches(entry.type));
};

export const applyTimeframeFilter = (
  entries: LocalEntry[],
  timeframe: EntryTimeframe,
  now: number = Date.now()
): LocalEntry[] => {
  if (timeframe === 'all' || !entries.length) return entries;
  const today = dayjs(now).startOf('day');
  const start =
    timeframe === 'month'
      ? today.startOf('month')
      : today.subtract(timeframe === '7d' ? 6 : 29, 'day');
  const from = start.valueOf();
  const until = today.add(1, 'day').valueOf();
  return entries.filter((entry) => {
    const ts = entryTimestamp(entry);
    return ts >= from && ts < until;
  });
};

export const sortEntriesByMode = (entries: LocalEntry[], sortMode: EntrySortMode): LocalEntry[] => {
  if (entries.length < 2) return entries;
  // Parse once per entry, not on every comparison. Never rank one currency against another.
  const rows = entries.map((entry) => ({
    entry,
    timestamp: entryTimestamp(entry),
    code: sortMode === 'amount' ? currencyOf(entry) : '',
    units: sortMode === 'amount' ? entryMinorUnits(entry) : 0n,
  }));
  rows.sort((a, b) => {
    if (a.code !== b.code) return a.code < b.code ? -1 : 1;
    if (a.units !== b.units) return a.units > b.units ? -1 : 1;
    if (!Number.isFinite(a.timestamp)) return Number.isFinite(b.timestamp) ? 1 : 0;
    return Number.isFinite(b.timestamp) ? b.timestamp - a.timestamp : -1;
  });
  return rows.map((row) => row.entry);
};

export function formatUnits(units: bigint, currency: string, locale: string) {
  return formatLedgerAmount(minorUnitsToDecimal(units, currencyScale(currency)), currency, locale);
}

export function summarizeByCurrency(entries: readonly LocalEntry[]) {
  const summaries = new Map<
    string,
    {
      currency: string;
      income: bigint;
      expense: bigint;
      count: number;
      topCategory: string;
      lastTimestamp: number;
      average: bigint;
    }
  >();
  const totals = new Map<string, Map<string, bigint>>();
  for (const entry of entries) {
    const currency = currencyOf(entry);
    const amount = entryMinorUnits(entry);
    const summary = summaries.get(currency) ?? {
      currency,
      income: 0n,
      expense: 0n,
      count: 0,
      topCategory: FALLBACK_CATEGORY,
      lastTimestamp: 0,
      average: 0n,
    };
    if (isIncome(entry.type)) summary.income += amount;
    else if (isExpense(entry.type)) summary.expense += amount;
    else throw new Error('Invalid transaction type');
    summary.count += 1;
    const date = entryTimestamp(entry);
    if (date > summary.lastTimestamp) summary.lastTimestamp = date;

    const category = ensureCategory(entry.category);
    const byCategory = totals.get(currency) ?? new Map<string, bigint>();
    byCategory.set(category, (byCategory.get(category) ?? 0n) + amount);
    totals.set(currency, byCategory);
    summaries.set(currency, summary);
  }
  for (const summary of summaries.values()) {
    let max = -1n;
    for (const [name, total] of totals.get(summary.currency) ?? []) {
      if (total > max) {
        max = total;
        summary.topCategory = name;
      }
    }
    // Nonnegative transaction magnitudes, rounded half up to the currency's minor unit.
    const count = BigInt(summary.count);
    summary.average = (summary.income + summary.expense + count / 2n) / count;
  }
  return [...summaries.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

export type CurrencySummary = ReturnType<typeof summarizeByCurrency>[number];

// Keep the older single-currency API for callers that expect numeric amounts.
// Preserve the exact decimal text when a value would lose precision as a number.
function legacyValue(amount: bigint, currency: string) {
  const decimal = minorUnitsToDecimal(amount, currencyScale(currency));
  const value = Number(decimal);
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) &&
    entryMinorUnits({ currency, amount: value }) === amount
    ? value
    : decimal;
}

export function summarizeEntries(entries: LocalEntry[]) {
  const summaries = summarizeByCurrency(entries);
  if (summaries.length > 1) throw new Error('Choose one currency for this summary.');
  const summary = summaries[0];
  return {
    total: summary ? legacyValue(summary.income + summary.expense, summary.currency) : 0,
    avg: summary ? legacyValue(summary.average, summary.currency) : 0,
    count: summary?.count ?? 0,
    topCategory: summary?.topCategory ?? FALLBACK_CATEGORY,
    lastTimestamp: summary?.lastTimestamp ?? 0,
  };
}

export type EntrySummary = ReturnType<typeof summarizeEntries>;

export const buildEntryDisplay = (
  entries: LocalEntry[] | undefined,
  opts: { type: 'in' | 'out'; timeframe: EntryTimeframe; sortMode: EntrySortMode },
  now: number = Date.now()
) => {
  const typedEntries = selectEntriesByType(entries, opts.type);
  const filteredEntries = applyTimeframeFilter(typedEntries, opts.timeframe, now);
  const sortedEntries = sortEntriesByMode(filteredEntries, opts.sortMode);
  return {
    typedEntries,
    filteredEntries,
    sortedEntries,
  };
};
