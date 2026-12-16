import {
  ensureCategory,
  getIconForCategory,
  validateCustomCategory,
} from '../src/constants/categories';

test('retains custom and historic labels instead of changing them to Other', () => {
  expect(ensureCategory(' Travel ')).toBe('Travel');
  expect(ensureCategory('SALARY')).toBe('Salary');
  expect(ensureCategory(null)).toBe('Other');
  expect(validateCustomCategory('Personal project')).toBe('Personal project');
  expect(() => validateCustomCategory(' ')).toThrow();
  expect(() => validateCustomCategory('x'.repeat(81))).toThrow();
  expect(() => validateCustomCategory('bad\nname')).toThrow();
  expect(getIconForCategory('constructor')).toBe('category');
});
