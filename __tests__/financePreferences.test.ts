import {
  changeCategory,
  removeCategory,
  DEFAULT_FINANCE_PREFERENCES,
  entriesForCurrency,
  supportsLedgerCurrency,
} from '../src/utils/financePreferences';

test('category changes affect future choices without mutating the original list', () => {
  const original = DEFAULT_FINANCE_PREFERENCES.categories;
  const renamed = changeCategory(original, 'Groceries', 'Food');
  expect(renamed).toContain('Groceries');
  expect(original).toContain('Food');
  expect(removeCategory(renamed, 'Groceries')).not.toContain('Groceries');
  expect(() => changeCategory(original, 'food')).toThrow();
  expect(() => removeCategory(['Only'], 'Only')).toThrow();
});

test('switching currency selects a ledger without modifying original records', () => {
  const rows = [{ amount: 500 }, { amount: 20, currency: 'USD' }, { amount: 30, currency: 'EUR' }];
  expect(entriesForCurrency(rows, 'INR')).toEqual([{ amount: 500 }]);
  expect(entriesForCurrency(rows, 'USD')).toEqual([{ amount: 20, currency: 'USD' }]);
  expect(rows).toHaveLength(3);
  expect(supportsLedgerCurrency('USD')).toBe(true);
  expect(supportsLedgerCurrency('KWD')).toBe(true);
  expect(supportsLedgerCurrency('XXX')).toBe(false);
});
