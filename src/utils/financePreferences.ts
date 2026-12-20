import { ALLOWED_CATEGORIES, validateCustomCategory } from '../constants/categories';
import { countries, currencies } from '../constants/iso.json';
import { currencyScale, legacyCurrency, entryDecimal, type AmountEntry } from './money';

export type FinancePreferences = {
  currency: string;
  reportingCurrency: string;
  country: string;
  locale: string;
  categories: string[];
};
export const DEFAULT_FINANCE_PREFERENCES: FinancePreferences = {
  currency: 'INR',
  reportingCurrency: 'INR',
  country: 'IN',
  locale: 'en-IN',
  categories: [...ALLOWED_CATEGORIES],
};

export const COUNTRIES = [...countries].sort((a, b) => a.name.localeCompare(b.name));
export const SUPPORTED_CURRENCIES = currencies.filter((row) => row.scale != null);
const validCodes = new Set(SUPPORTED_CURRENCIES.map((row) => row.code));
export const supportsLedgerCurrency = (code: string) => validCodes.has(code);
export const countryFlag = (code: string) =>
  /^[A-Z]{2}$/.test(code)
    ? String.fromCodePoint(...[...code].map((letter) => 127397 + letter.charCodeAt(0)))
    : '';
export const suggestCurrency = (region: string) =>
  COUNTRIES.find((c) => c.code === region)?.currency ?? null;
export function regionLocale(language: string, country: string) {
  const lang = language.split(/[-_]/)[0];
  return (/^[a-z]{2,3}$/i.test(lang) ? lang : 'en') + '-' + country;
}
export function normalizePreferences(
  saved: Partial<FinancePreferences>,
  region: string,
  language: string,
  existing: boolean
): FinancePreferences {
  const country = COUNTRIES.find((c) => c.code === (saved.country || region))?.code ?? 'IN';
  const currency = saved.currency ?? (existing ? 'INR' : (suggestCurrency(country) ?? 'INR'));
  const reportingCurrency = saved.reportingCurrency ?? currency;
  if (
    !supportsLedgerCurrency(currency) ||
    !supportsLedgerCurrency(reportingCurrency) ||
    (saved.country && saved.country !== country)
  )
    throw new Error('Unsupported saved currency or country.');
  const names = saved.categories ?? [...ALLOWED_CATEGORIES];
  if (!Array.isArray(names) || names.some((name) => typeof name !== 'string'))
    throw new Error('Invalid saved categories.');
  return {
    country,
    currency,
    reportingCurrency,
    locale: regionLocale(language, country),
    categories: names,
  };
}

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

export const currencyOf = (entry: { currency?: string | null }) => legacyCurrency(entry.currency);
export const entriesForCurrency = <T extends { currency?: string | null }>(
  entries: readonly T[],
  currency: string
): T[] => entries.filter((entry) => currencyOf(entry) === currency);
const formatters = new Map<string, Intl.NumberFormat>();
export function currencySymbol(currency: string, locale?: string) {
  try {
    return (
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
      })
        .formatToParts(1)
        .find((x) => x.type === 'currency')?.value ?? currency
    );
  } catch {
    return currency;
  }
}
export function formatLedgerAmount(amount: number | string, currency: string, locale?: string) {
  try {
    const scale = currencyScale(currency);
    const key = String(locale) + '/' + currency;
    let formatter = formatters.get(key);
    if (!formatter) {
      formatter = new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        currencyDisplay: 'code',
        minimumFractionDigits: scale,
        maximumFractionDigits: scale,
      });
      formatters.set(key, formatter);
    }
    if (typeof amount === 'number') return Number.isFinite(amount) ? formatter.format(amount) : '—';
    if (!/^-?\d+(?:\.\d+)?$/.test(amount)) return '—';
    const [whole, fraction = ''] = amount.split('.');
    if (fraction.length > scale) return currency + ' ' + amount;
    // Keep integer groups exact on engines that coerce decimal strings to double.
    const base = whole === '-0' ? -0 : BigInt(whole);
    const digits = fraction.padEnd(scale, '0');
    return formatter
      .formatToParts(base)
      .map((p) => (p.type === 'fraction' ? digits : p.value))
      .join('');
  } catch {
    return currency + ' ' + String(amount);
  }
}
export function formatEntry(entry: AmountEntry, locale?: string) {
  try {
    return formatLedgerAmount(entryDecimal(entry), currencyOf(entry), locale);
  } catch {
    return String(entry.currency ?? 'INR') + ' ' + String(entry.amount ?? '—');
  }
}
