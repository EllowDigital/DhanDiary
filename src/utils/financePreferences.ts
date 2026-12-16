import { ALLOWED_CATEGORIES, validateCustomCategory } from '../constants/categories';

export type FinancePreferences = { currency: string; categories: string[] };

export const DEFAULT_FINANCE_PREFERENCES: FinancePreferences = {
  currency: 'INR',
  categories: [...ALLOWED_CATEGORIES],
};

export const SUPPORTED_CURRENCIES = [{ code: 'INR', name: 'Indian Rupee' }];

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
