import {
  deleteTransaction,
  upsertTransactionFromRemote,
  type TransactionRow,
} from '../src/db/transactions';

const mockRead = jest.fn();
const mockWrite = jest.fn();
jest.mock('../src/db/sqlite', () => ({ initDB: async () => {} }));
jest.mock('../src/db/sqliteClient', () => ({
  atomic: (job: (db: object) => unknown) => job({ getFirstAsync: mockRead, runAsync: mockWrite }),
}));
jest.mock('../src/utils/dbEvents', () => ({ notifyEntriesChanged: jest.fn() }));

const row: TransactionRow = {
  id: 't1',
  user_id: 'u1',
  date: '2025-01-01',
  created_at: '2025-01-01',
  updated_at: 1000,
  amount: 50,
  amount_minor: '5000',
  amount_scale: 2,
  currency: 'INR',
  type: 'income',
  server_version: 10,
  sync_status: 1,
  need_sync: 0,
};

test('a scoped delete creates a pending tombstone, and a later pull cannot resurrect it', async () => {
  mockRead.mockResolvedValueOnce(row);
  mockWrite.mockResolvedValue({ changes: 1 });
  await deleteTransaction(row.id, row.user_id);
  const [statement, params] = mockWrite.mock.calls[0];
  expect(statement).toContain('sync_status=2, need_sync=1');
  expect(params.slice(-2)).toEqual([row.user_id, row.id]);
  mockRead.mockResolvedValue({
    ...row,
    deleted_at: params[0],
    sync_status: 2,
    need_sync: 0,
    server_version: 11,
  });
  const result = await upsertTransactionFromRemote({
    ...row,
    amount_minor: '5000',
    amount_scale: 2,
    server_version: 12,
    updated_at: 2000,
    deleted_at: null,
  });
  expect(result).toBe('conflict');
  expect(mockWrite).toHaveBeenCalledTimes(1);
});
