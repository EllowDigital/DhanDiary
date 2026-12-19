import dayjs from 'dayjs';
import { currencyScale, entryMinorUnits, legacyCurrency, minorUnitsToDecimal } from './money';
import { Conversion, makeConverter, usedRates } from './exchangeRates';
import { isExpense, isIncome } from './transactionType';

export type ReportItem = {
  date?: string | number | Date | null;
  type: string;
  category?: string | null;
  category_id?: string | null;
  amount: number | string;
  currency?: string | null;
  amount_minor?: string | null;
  amount_scale?: number | null;
  note?: string | null;
  created_at?: string | number | Date | null;
  deleted_at?: string | number | null;
  sync_status?: number;
};

export type ReportOptions = {
  groupBy?: 'none' | 'category';
  locale?: string;
  conversion?: Conversion;
  includeNotes?: boolean;
};

export const reportDate = (input: ReportItem['date']) => {
  if (input == null || input === '') return dayjs(NaN);
  if (typeof input === 'number' || (typeof input === 'string' && /^-?\d+$/.test(input))) {
    const n = Number(input);
    return dayjs(Math.abs(n) < 32_503_680_000 ? n * 1000 : n);
  }
  // Treat date-only records as local calendar dates. Zoned timestamps are
  // normalized to the same local day as the report's inclusive date filter.
  const date = dayjs(input);
  if (
    typeof input === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(input) &&
    date.format('YYYY-MM-DD') !== input
  )
    return dayjs(NaN);
  return date;
};

export function reportAmount(item: ReportItem) {
  const currency = legacyCurrency(item.currency);
  if (!isIncome(item.type) && !isExpense(item.type)) throw new Error('Invalid transaction type');
  return {
    currency,
    income: isIncome(item.type),
    category: item.category || 'Uncategorized',
    units: entryMinorUnits(item),
  };
}

type Balance = { currency: string; category?: string; income: bigint; expense: bigint };
function increment(
  map: Map<string, Balance>,
  currency: string,
  income: boolean,
  units: bigint,
  category?: string
) {
  const key = category == null ? currency : currency + '/' + category;
  const row = map.get(key) ?? { currency, category, income: 0n, expense: 0n };
  if (income) row.income += units;
  else row.expense += units;
  map.set(key, row);
}

function balances(map: Map<string, Balance>) {
  return Array.from(map.values())
    .sort(
      (a, b) =>
        a.currency.localeCompare(b.currency) || (a.category ?? '').localeCompare(b.category ?? '')
    )
    .map(({ currency, category, income, expense }) => {
      const scale = currencyScale(currency);
      return {
        category,
        currency,
        income: minorUnitsToDecimal(income, scale),
        expense: minorUnitsToDecimal(expense, scale),
        net: minorUnitsToDecimal(income - expense, scale),
      };
    });
}

export const buildReport = (data: readonly ReportItem[], options: ReportOptions) => {
  const totals = new Map<string, Balance>();
  const categories = new Map<string, Balance>();
  const estimates = new Map<string, Balance>();
  const estimatedCategories = new Map<string, Balance>();
  const { conversion } = options;
  const convert = conversion && makeConverter(conversion);
  const rows = [];
  for (const entry of data) {
    if (entry.deleted_at != null || entry.sync_status === 2) continue;
    const { currency, income, category, units } = reportAmount(entry);
    const date = reportDate(entry.date ?? entry.created_at);
    if (!date.isValid()) throw new Error('Invalid transaction date');
    const created = reportDate(entry.created_at);
    increment(totals, currency, income, units);
    if (options.groupBy === 'category') increment(categories, currency, income, units, category);
    let convertedAmount: string | undefined;
    if (conversion && convert) {
      const estimate = convert(units, currency);
      const target = conversion.currency;
      increment(estimates, target, income, estimate);
      if (options.groupBy === 'category')
        increment(estimatedCategories, target, income, estimate, category);
      convertedAmount = minorUnitsToDecimal(estimate, currencyScale(target));
    }
    // Whitelist public fields. Never include user IDs, sync state, or hidden notes.
    rows.push({
      date: date.format('YYYY-MM-DD'),
      type: income ? 'income' : 'expense',
      category,
      note: options.includeNotes === false ? undefined : (entry.note ?? undefined),
      amount: minorUnitsToDecimal(units, currencyScale(currency)),
      currency,
      created_at: created.isValid() ? created.format('YYYY-MM-DD HH:mm:ss') : undefined,
      convertedAmount,
      convertedCurrency: conversion?.currency,
    });
  }
  return {
    rows,
    totals: balances(totals),
    categories: balances(categories),
    conversion: conversion && {
      currency: conversion.currency,
      source: conversion.rates.source,
      fetchedAt: conversion.rates.fetchedAt,
      cached: conversion.rates.cached,
      method: 'Current reference rates. Round each transaction to the nearest minor unit, half up.',
      base: 'EUR',
      quotes: usedRates(conversion, Array.from(totals.keys())),
      totals: balances(estimates),
      categories: balances(estimatedCategories),
    },
  };
};
export type Report = ReturnType<typeof buildReport>;
