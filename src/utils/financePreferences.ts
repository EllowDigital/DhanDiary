import { ALLOWED_CATEGORIES, validateCustomCategory } from '../constants/categories';

export type FinancePreferences = { currency: string; categories: string[] };

export const DEFAULT_FINANCE_PREFERENCES: FinancePreferences = {
  currency: 'INR',
  categories: [...ALLOWED_CATEGORIES],
};

// Deliberately limited to currencies with two decimal places supported by the local ledger.
export const SUPPORTED_CURRENCIES = [
  { code: 'INR', name: 'Indian Rupee' },
  { code: 'USD', name: 'US Dollar' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'British Pound' },
  { code: 'AED', name: 'UAE Dirham' },
  { code: 'CAD', name: 'Canadian Dollar' },
  { code: 'AUD', name: 'Australian Dollar' },
  { code: 'SGD', name: 'Singapore Dollar' },
  { code: 'CHF', name: 'Swiss Franc' },
  { code: 'NZD', name: 'New Zealand Dollar' },
  { code: 'CNY', name: 'Chinese Yuan' },
  { code: 'SAR', name: 'Saudi Riyal' },
];

export const supportsLedgerCurrency = (code: string) =>
  SUPPORTED_CURRENCIES.some((item) => item.code === code);

export const changeCategory = (categories: string[], input: string, previous?: string) => {
  const name = validateCustomCategory(input);
  if (categories.some((item) => item !== previous && item.toLowerCase() === name.toLowerCase())) {
    throw new Error('A category with this name already exists.');
  }
  if (previous !== undefined && !categories.includes(previous)) {
    throw new Error('Category no longer exists.');
  }
  return previous === undefined
    ? [...categories, name]
    : categories.map((item) => (item === previous ? name : item));
};

export const removeCategory = (categories: string[], name: string) => {
  if (categories.length === 1 && categories[0] === name) {
    throw new Error('Keep at least one category for new transactions.');
  }
  return categories.filter((item) => item !== name);
};

export const currencyOf = (entry: { currency?: string | null }) => entry.currency ?? 'INR';

export const entriesForCurrency = <T extends { currency?: string | null }>(
  entries: readonly T[],
  currency: string
): T[] => entries.filter((entry) => currencyOf(entry) === currency);

const formatters = new Map<string, Intl.NumberFormat>();

export const formatLedgerAmount = (amount: number, currency: string) => {
  if (!Number.isFinite(amount)) return '—';
  try {
    let formatter = formatters.get(currency);
    if (!formatter) {
      formatter = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
        style: 'currency',
        currency,
        currencyDisplay: 'code',
      });
      formatters.set(currency, formatter);
    }
    return formatter.format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
};
