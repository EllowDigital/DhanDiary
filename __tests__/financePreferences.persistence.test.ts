import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { seedCategories } from '../src/db/categories';
import { loadFinancePreferences, saveFinancePreferences } from '../src/db/financePreferences';
import { atomic, getFirstAsync, runAsync, type DatabaseClient } from '../src/db/sqliteClient';

jest.mock('../src/db/sqlite', () => ({ initDB: jest.fn(async () => {}) }));
jest.mock('../src/db/categories', () => ({ seedCategories: jest.fn(async () => {}) }));
jest.mock('../src/db/sqliteClient', () => ({
  atomic: jest.fn(),
  getFirstAsync: jest.fn(),
  runAsync: jest.fn(),
}));
jest.mock('expo-localization', () => ({ getLocales: jest.fn() }));

const rows = new Map<string, string>();
const existingTransactions = new Map<string, boolean>();
const rawRead = jest.mocked(getFirstAsync);
const rawWrite = jest.mocked(runAsync);
const legacyRead = jest.mocked(AsyncStorage.getItem);

beforeEach(() => {
  jest.clearAllMocks();
  rows.clear();
  existingTransactions.clear();
  legacyRead.mockResolvedValue(null);
  jest.mocked(getLocales).mockReturnValue([] as unknown as ReturnType<typeof getLocales>);
  rawRead.mockImplementation(
    async <T>(sql: string, args: NonNullable<Parameters<typeof getFirstAsync>[1]> = []) => {
      const key = String(args[0]);
      if (sql.includes('FROM transactions'))
        return (existingTransactions.has(key) ? { 1: 1 } : null) as T | null;
      return (rows.has(key) ? { value: rows.get(key) } : null) as T | null;
    }
  );
  rawWrite.mockImplementation(async (sql, args = []) => {
    // Preferences must never write to the transaction or category table.
    if (sql.startsWith('INSERT INTO meta')) {
      const [key, value] = args.map(String);
      if (!rows.has(key)) rows.set(key, value);
    } else if (sql.startsWith('UPDATE meta')) {
      const [value, key] = args.map(String);
      if (rows.has(key)) rows.set(key, value);
    } else {
      throw new Error('Unexpected ledger write');
    }
    return { lastInsertRowId: 0, changes: 1 };
  });
  let pending: Promise<unknown> = Promise.resolve();
  jest.mocked(atomic).mockImplementation(<T>(work: (db: DatabaseClient) => Promise<T>) => {
    const next = pending.then(() =>
      work({
        runAsync: rawWrite,
        getFirstAsync: rawRead,
        getAllAsync: async () => [],
      })
    );
    pending = next.catch(() => {});
    return next;
  });
});

test('concurrent partial saves stay scoped to their owner and keep both choices', async () => {
  await Promise.all([loadFinancePreferences('local-a'), loadFinancePreferences('local-b')]);
  await Promise.all([
    saveFinancePreferences('local-a', { currency: 'JPY' }),
    saveFinancePreferences('local-a', { reportingCurrency: 'USD' }),
    saveFinancePreferences('local-b', { country: 'GB' }),
  ]);
  await expect(loadFinancePreferences('local-a')).resolves.toMatchObject({
    country: 'IN',
    currency: 'JPY',
    reportingCurrency: 'USD',
  });
  await expect(loadFinancePreferences('local-b')).resolves.toMatchObject({
    country: 'GB',
    currency: 'INR',
    reportingCurrency: 'INR',
  });
});

test('legacy choices seed once for the original subject and do not delete the old copy', async () => {
  legacyRead.mockImplementation(async (key) =>
    key === 'finance_preferences_v1:user_a'
      ? JSON.stringify({
          country: 'US',
          currency: 'USD',
          reportingCurrency: 'JPY',
          categories: ['Freelance'],
        })
      : null
  );
  await expect(loadFinancePreferences('local-a', 'user_a')).resolves.toMatchObject({
    country: 'US',
    currency: 'USD',
    reportingCurrency: 'JPY',
  });
  expect(seedCategories).toHaveBeenCalledWith('local-a', ['Freelance']);
  await expect(loadFinancePreferences('local-b', 'user_b')).resolves.toMatchObject({
    currency: 'INR',
  });
  await loadFinancePreferences('local-a', 'user_a');
  expect(legacyRead.mock.calls.filter(([key]) => key.endsWith('user_a'))).toHaveLength(1);
  expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
});

test('changing currency writes only account preference metadata', async () => {
  existingTransactions.set('local-a', true);
  await loadFinancePreferences('local-a');
  rawWrite.mockClear();
  await saveFinancePreferences('local-a', { currency: 'KWD' });
  expect(rawWrite).toHaveBeenCalledTimes(1);
  expect(rawWrite).toHaveBeenCalledWith('UPDATE meta SET value = ? WHERE key = ?', [
    JSON.stringify({ country: 'IN', currency: 'KWD', reportingCurrency: 'INR' }),
    'finance_preferences_v2:local-a',
  ]);
  expect(existingTransactions.has('local-a')).toBe(true);
});
