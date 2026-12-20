import { updateTransaction, type TransactionRow } from '../src/db/transactions';
import { notifyEntriesChanged } from '../src/utils/dbEvents';

const mockRead = jest.fn();
const mockWrite = jest.fn();
jest.mock('../src/db/sqlite', () => ({ initDB: async () => {} }));
jest.mock('../src/db/sqliteClient', () => ({
  atomic: (job: (db: object) => unknown) => job({ getFirstAsync: mockRead, runAsync: mockWrite }),
}));
jest.mock('../src/utils/dbEvents', () => ({ notifyEntriesChanged: jest.fn() }));

const current: TransactionRow = {
  id: 't2',
  user_id: 'u1',
  date: '2025-01-01T12:00:00.000Z',
  created_at: '2025-01-01',
  updated_at: 1000,
  amount: 50,
  amount_minor: '5000',
  amount_scale: 2,
  currency: 'INR',
  type: 'income',
  category: 'Historical label',
  category_id: 'archived',
  server_version: 9,
  sync_status: 1,
  need_sync: 0,
};
beforeEach(() => {
  jest.clearAllMocks();
  mockRead.mockResolvedValue(current);
  mockWrite.mockResolvedValue({ changes: 1 });
});

test('metadata edit updates the date without recomputing money or categories', async () => {
  const date = '2025-01-02T12:00:00.000Z';
  const updated = await updateTransaction({ id: 't2', user_id: 'u1', date, updated_at: 1000 });
  expect(updated).toMatchObject({
    date,
    amount_minor: '5000',
    category: 'Historical label',
    category_id: 'archived',
    need_sync: 1,
  });
  expect(mockRead).toHaveBeenCalledWith(expect.stringContaining('WHERE user_id = ? AND id = ?'), [
    'u1',
    't2',
  ]);
  expect(mockWrite.mock.calls[0][1].slice(-2)).toEqual(['u1', 't2']);
  expect(notifyEntriesChanged).toHaveBeenCalledTimes(1);
});

test('a concurrent revision is not overwritten', async () => {
  await expect(
    updateTransaction({ id: 't2', user_id: 'u1', note: 'new', updated_at: 999 })
  ).rejects.toThrow('Transaction changed');
  expect(mockWrite).not.toHaveBeenCalled();
});
