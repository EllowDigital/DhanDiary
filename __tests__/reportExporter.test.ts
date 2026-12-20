import { writeAsStringAsync } from 'expo-file-system/legacy';
import * as XLSX from 'xlsx-js-style';
import { exportToFile } from '../src/utils/reportExporter';

jest.mock('expo-file-system', () => ({ cacheDirectory: 'file:///cache/' }));
jest.mock('expo-file-system/legacy', () => ({ writeAsStringAsync: jest.fn() }));
jest.mock('expo-print', () => ({}));
jest.mock('expo-sharing', () => ({}));

test('Excel export writes a readable statement and category summary', async () => {
  const path = await exportToFile(
    'excel',
    [
      { date: '2026-03-01', type: 'income', category: 'Travel', amount: 100 },
      { date: '2026-03-02', type: 'expense', category: 'Travel', amount: 35 },
    ],
    { title: 'March report', periodLabel: 'March 2026', groupBy: 'category' }
  );

  expect(path).toBe('file:///cache/march_report.xlsx');
  expect(writeAsStringAsync).toHaveBeenCalledWith(path, expect.any(String), { encoding: 'base64' });
  const contents = jest.mocked(writeAsStringAsync).mock.calls[0][1];
  const workbook = XLSX.read(contents, { type: 'base64' });
  expect(workbook.SheetNames).toEqual(['Statement', 'Summary']);
  expect(workbook.Sheets.Statement.E12.v).toBe(100);
  expect(workbook.Sheets.Statement.E13.v).toBe(-35);
  expect(workbook.Sheets.Summary.A6.v).toBe('Travel');
  expect(workbook.Sheets.Summary.D6.v).toBe(65);
});

test.each(['pdf', 'excel'] as const)('rejects mixed currencies in %s summaries', async (format) => {
  await expect(
    exportToFile(
      format,
      [
        { date: '2026-03-01', type: 'income', category: 'Travel', amount: 100, currency: 'INR' },
        { date: '2026-03-02', type: 'expense', category: 'Travel', amount: 35, currency: 'USD' },
      ],
      { title: 'Mixed report', periodLabel: 'March 2026' }
    )
  ).rejects.toThrow('Mixed currencies');
});
