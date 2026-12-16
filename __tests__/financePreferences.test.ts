import { changeCategory, removeCategory, DEFAULT_FINANCE_PREFERENCES } from '../src/utils/financePreferences';

test('category changes affect future choices without mutating the original list', () => {
  const original = DEFAULT_FINANCE_PREFERENCES.categories;
  const renamed = changeCategory(original, 'Groceries', 'Food');
  expect(renamed).toContain('Groceries');
  expect(original).toContain('Food');
  expect(removeCategory(renamed, 'Groceries')).not.toContain('Groceries');
  expect(() => changeCategory(original, 'food')).toThrow();
  expect(() => removeCategory(['Only'], 'Only')).toThrow();
});
