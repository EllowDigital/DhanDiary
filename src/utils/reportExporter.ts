import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as Files from 'expo-file-system/legacy';
import * as XLSX from 'xlsx-js-style';
import { uuidv4 } from './uuid';
import { formatLedgerAmount } from './financePreferences';
import { buildReport, Report, ReportItem, ReportOptions, reportDate } from './report';

type Format = 'pdf' | 'excel' | 'json' | 'csv';
export type ExportOptions = ReportOptions & { title: string; periodLabel: string };

export const exportToFile = async (
  format: Format,
  data: readonly ReportItem[],
  options: ExportOptions
): Promise<string> => {
  const report = buildReport(data, options);
  if (!report.rows.length) throw new Error('No transactions to export.');
  if (format === 'pdf') return generatePdf(report, options);
  if (!Files.cacheDirectory) throw new Error('No writable report folder available.');
  const { title, periodLabel } = options;
  const path =
    Files.cacheDirectory +
    title.replace(/[^a-z0-9]/gi, '_').toLowerCase() +
    '_' +
    uuidv4() +
    (format === 'excel' ? '.xlsx' : '.' + format);
  const contents =
    format === 'excel'
      ? generateExcel(report, options)
      : format === 'csv'
        ? generateCsv(report)
        : JSON.stringify(
            {
              meta: { title, period: periodLabel, generated: new Date().toISOString() },
              data: report.rows,
              totals: report.totals,
              categories: report.categories,
              conversion: report.conversion,
            },
            null,
            2
          );
  try {
    await Files.writeAsStringAsync(path, contents, {
      encoding: format === 'excel' ? 'base64' : 'utf8',
    });
  } catch (error) {
    await discardReport(path);
    throw error;
  }
  return path;
};

export const discardReport = async (path: string) => {
  // Reports (including Expo Print PDFs) are created in the private cache.
  if (!Files.cacheDirectory || !path.startsWith(Files.cacheDirectory)) return;
  try {
    await Files.deleteAsync(path, { idempotent: true });
  } catch {
    // Cache eviction can race cleanup. Do not expose paths or report data in logs.
  }
};

export const shareFile = async (filePath: string, signal?: AbortSignal) => {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error('Sharing is unavailable on this device.');
  if (signal?.aborted) return;
  await Sharing.shareAsync(filePath, {
    mimeType: filePath.endsWith('.xlsx')
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : undefined,
    UTI: filePath.endsWith('.xlsx') ? 'com.microsoft.excel.xlsx' : undefined,
  });
  // On Android the chooser can return before the receiver opens its URI.
  setTimeout(() => void discardReport(filePath), 5 * 60_000);
  return true;
};

function escapeHtml(value?: string) {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const valuationLabel = 'Estimated at current reference rates, rounded per transaction';
function rateRows(conversion: NonNullable<Report['conversion']>) {
  return [
    [valuationLabel],
    ['Source', conversion.source],
    ['Retrieved (UTC)', conversion.fetchedAt],
    ['Currency', 'Units per EUR', 'Observation date'],
    ...conversion.quotes.map(({ code, date, rate }) => [code, rate, date]),
  ];
}

async function generatePdf(report: Report, options: ExportOptions) {
  const { title, periodLabel, locale } = options;
  const { rows, totals, categories, conversion } = report;
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const money = (value: string, code: string) => formatLedgerAmount(value, code, locale);
  const cells = (values: (string | undefined)[], tag: 'td' | 'th' = 'td') =>
    '<tr>' +
    values.map((value) => '<' + tag + '>' + escapeHtml(value) + '</' + tag + '>').join('') +
    '</tr>';
  const summary = (heading: string, lines: Report['totals'], grouped = false) =>
    !lines.length
      ? ''
      : `<h2>${heading}</h2>
      <table><thead>${cells([grouped ? 'Category' : 'Currency', 'Income', 'Expenses', 'Net'], 'th')}</thead>
      <tbody>${lines
        .map((line) =>
          cells([
            line.category ?? line.currency,
            money(line.income, line.currency),
            money(line.expense, line.currency),
            money(line.net, line.currency),
          ])
        )
        .join('')}</tbody></table>`;
  const rateTable = conversion
    ? `
    ${summary('Estimated totals', conversion.totals)}
    ${summary('Estimated by category', conversion.categories, true)}
    <p>${valuationLabel}</p>
    <p>${escapeHtml(conversion.source)} · Retrieved ${escapeHtml(conversion.fetchedAt)}</p>
    <table>${rateRows(conversion)
      .slice(3)
      .map((row) => cells(row))
      .join('')}</table>`
    : '';
  const showNotes = options.includeNotes !== false;
  const html = `<!doctype html><html><head><meta charset="utf-8">
    <style>
    body {font:12px Arial,sans-serif;color:#0f172a;padding:18px}
    h1 {font-size:22px;margin-bottom:4px} h2 {font-size:15px;margin-top:20px;break-after:avoid}
    p {color:#475569;overflow-wrap:anywhere}
    table {width:100%;border-collapse:collapse;table-layout:fixed}
    tr {break-inside:avoid} tr:nth-child(even) {background:#f8fafc}
    th,td {text-align:right;padding:7px;border-bottom:1px solid #e2e8f0;overflow-wrap:anywhere}
    th {background:#eaf0ff;color:#1e40af} th:first-child,td:first-child {text-align:left}
    </style></head><body>
    <h1>${escapeHtml(title)}</h1><p>${escapeHtml(periodLabel)} · DhanDiary</p>
    ${summary('Original totals by currency', totals)}
    ${summary('Original amounts by category', categories, true)}
    ${rateTable}
    <h2>Transactions</h2>
    <table><thead>${cells(
      [
        'Date',
        'Category',
        ...(showNotes ? ['Note'] : []),
        'Original',
        ...(conversion ? ['Estimated'] : []),
      ],
      'th'
    )}</thead>
    <tbody>${rows
      .map((row) => {
        const sign = row.type === 'income' ? '+ ' : '− ';
        return cells([
          date.format(reportDate(row.date).toDate()),
          row.category,
          ...(showNotes ? [row.note] : []),
          sign + money(row.amount, row.currency),
          ...(row.convertedAmount && row.convertedCurrency
            ? [sign + money(row.convertedAmount, row.convertedCurrency)]
            : []),
        ]);
      })
      .join('')}</tbody></table></body></html>`;
  const { uri } = await Print.printToFileAsync({ html, base64: false });
  return uri;
}

// Quoting alone doesn't prevent spreadsheets from interpreting a label or note
// as a formula. Prefix dangerous user-supplied cells, including after whitespace.
function csvText(text = '') {
  const value =
    /^[\s\u200b]*[=+@\-＝＋＠－]/u.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + value.replace(/"/g, '""') + '"';
}

function generateCsv({ rows, totals, categories, conversion }: Report) {
  const lines = [
    'Date,Type,Category,Amount,Currency,Note,CreatedAt' +
      (conversion ? ',Estimated Amount,Reporting Currency' : ''),
  ];
  for (const row of rows) {
    lines.push(
      [
        row.date,
        row.type,
        csvText(row.category),
        row.amount,
        row.currency,
        csvText(row.note),
        row.created_at,
        ...(conversion ? [row.convertedAmount, row.convertedCurrency] : []),
      ].join(',')
    );
  }
  function summary(label: string, items: Report['totals']) {
    if (!items.length) return;
    lines.push('', label, 'Currency,Category,Income,Expenses,Net');
    for (const row of items) {
      lines.push([row.currency, csvText(row.category), row.income, row.expense, row.net].join(','));
    }
  }
  summary('Original totals', totals);
  summary('Original amounts by category', categories);
  if (conversion) {
    summary('Estimated totals', conversion.totals);
    summary('Estimated amounts by category', conversion.categories);
    lines.push('', ...rateRows(conversion).map((row) => row.map(csvText).join(',')));
  }
  return '\ufeff' + lines.join('\r\n');
}

type Cell = string | XLSX.CellObject;
function amountCell(value: string): Cell {
  // Excel accepts 15 significant numeric digits. Keep larger values exact as text.
  if (value.replace(/\D/g, '').length > 15) return value;
  const places = value.split('.')[1]?.length ?? 0;
  return { t: 'n', v: Number(value), z: '#,##0' + (places ? '.' + '0'.repeat(places) : '') };
}

function generateExcel({ rows, totals, categories, conversion }: Report, options: ExportOptions) {
  const workbook = XLSX.utils.book_new();
  const now = new Date();
  workbook.Props = {
    Title: 'DhanDiary Statement',
    Subject: options.periodLabel,
    Author: 'DhanDiary',
    CreatedDate: now,
  };
  const makeSheet = (title: string, data: Cell[][], header: number, widths: number[]) => {
    const sheet = XLSX.utils.aoa_to_sheet(data);
    const endColumn = widths.length - 1;
    sheet['!cols'] = widths.map((wch) => ({ wch }));
    sheet['!merges'] = [0, 1, 2].map((r) => ({ s: { r, c: 0 }, e: { r, c: endColumn } }));
    sheet['!autofilter'] = {
      ref: 'A' + (header + 1) + ':' + XLSX.utils.encode_col(endColumn) + data.length,
    };
    sheet['!freeze'] = {
      xSplit: 0,
      ySplit: header + 1,
      topLeftCell: 'A' + (header + 2),
      state: 'frozen',
    };
    sheet.A1.s = { font: { bold: true, sz: 18, color: { rgb: '1E40AF' } } };
    for (let c = 0; c < widths.length; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: header, c })];
      if (cell)
        cell.s = {
          font: { bold: true, color: { rgb: 'FFFFFF' } },
          fill: { patternType: 'solid', fgColor: { rgb: '2563EB' } },
        };
    }
    XLSX.utils.book_append_sheet(workbook, sheet, title);
  };
  const period = ['Period · ' + options.periodLabel];
  const statement: Cell[][] = [
    ['DhanDiary'],
    ['Statement'],
    period,
    ['Generated ' + now.toISOString()],
    [],
    ['Original totals'],
  ];
  function addTotals(items: Report['totals']) {
    for (const row of items) {
      statement.push(
        ['Total Income', amountCell(row.income), '', '', '', row.currency],
        ['Total Expenses', amountCell(row.expense), '', '', '', row.currency],
        ['Net Balance', amountCell(row.net), '', '', '', row.currency]
      );
    }
  }
  addTotals(totals);
  if (conversion) {
    statement.push(['Estimated totals']);
    addTotals(conversion.totals);
  }
  statement.push([]);
  const header = statement.length;
  statement.push([
    'Date',
    'Category',
    'Note',
    'Statement Type',
    'Amount',
    'Currency',
    'Created At',
    ...(conversion ? ['Estimated Amount', 'Reporting Currency'] : []),
  ]);
  for (const row of rows) {
    const credit = row.type === 'income';
    const sign = credit ? '' : '-';
    statement.push([
      row.date,
      row.category,
      row.note ?? '',
      credit ? 'Credit' : 'Debit',
      amountCell(sign + row.amount),
      row.currency,
      row.created_at ?? '',
      ...(row.convertedAmount && row.convertedCurrency
        ? [amountCell(sign + row.convertedAmount), row.convertedCurrency]
        : []),
    ]);
  }
  makeSheet('Statement', statement, header, [
    28,
    26,
    36,
    18,
    23,
    12,
    23,
    ...(conversion ? [23, 20] : []),
  ]);
  function addCategories(title: string, items: Report['totals']) {
    if (!items.length) return;
    makeSheet(
      title,
      [
        ['DhanDiary'],
        [title + ' by category'],
        period,
        [],
        ['Category', 'Income', 'Expense', 'Net', 'Currency'],
        ...items.map((row) => [
          row.category ?? '',
          amountCell(row.income),
          amountCell(row.expense),
          amountCell(row.net),
          row.currency,
        ]),
      ],
      4,
      [30, 23, 23, 23, 12]
    );
  }
  addCategories('Summary', categories);
  if (conversion) {
    addCategories('Estimated', conversion.categories);
    const rates = XLSX.utils.aoa_to_sheet(rateRows(conversion));
    rates['!cols'] = [{ wch: 22 }, { wch: 58 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(workbook, rates, 'Reference rates');
  }
  return XLSX.write(workbook, { type: 'base64', bookType: 'xlsx' });
}
