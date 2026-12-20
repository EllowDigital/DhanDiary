import dayjs from 'dayjs';
import { aggregateWithPreferSummary } from '../src/services/aggregates';
import { getTransactionsByUser } from '../src/db/transactions';
import { checkNeonConnection } from '../src/api/neonClient';

jest.mock('../src/db/transactions', () => ({ getTransactionsByUser: jest.fn() }));
jest.mock('../src/api/neonClient', () => ({ checkNeonConnection: jest.fn() }));

test('offline reporting uses the scoped local snapshot and preserves a negative savings rate', async () => {
  const owner = '11111111-1111-1111-1111-111111111111';
  const common = {
    user_id: owner,
    currency: 'INR',
    date: '2026-01-01',
    created_at: '2026-01-01',
    updated_at: 1,
    server_version: 0,
    sync_status: 0,
  };
  jest.mocked(getTransactionsByUser).mockResolvedValue([
    { ...common, id: 't1', type: 'income', amount: 100, category: 'Salary' },
    { ...common, id: 't2', type: 'expense', amount: 150, category: 'Food' },
  ]);
  const result = await aggregateWithPreferSummary(owner, dayjs('2026-01-01'), dayjs('2026-01-02'), {
    allowRemote: false,
  });
  expect(checkNeonConnection).not.toHaveBeenCalled();
  expect(getTransactionsByUser).toHaveBeenCalledWith(owner);
  expect(result.totalIn).toBe(100);
  expect(result.totalOut).toBe(150);
  expect(result.net).toBe(-50);
  expect(Math.round(result.savingsRate)).toBe(-50);
  expect(result.dailyTrend.length).toBeGreaterThan(0);
});
