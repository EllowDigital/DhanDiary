type CurrencyEntry = { currency?: string | null };

// Only absent currency on a legacy record means INR. A present malformed value is an error.
export const legacyCurrency = (value?: string | null): string => {
  if (value == null) return 'INR';
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new Error('Invalid currency code');
  return code;
};

export const requireSingleCurrency = (entries: readonly CurrencyEntry[]): string => {
  const currencies = new Set(entries.map((entry) => legacyCurrency(entry.currency)));
  if (currencies.size > 1) {
    throw new Error('Mixed currencies: export CSV or JSON, or select a single currency.');
  }
  return currencies.values().next().value ?? 'INR';
};

// The scale must come from an approved currency dataset, not a guessed default.
export const decimalToMinorUnits = (amount: string, scale: number): bigint => {
  if (!Number.isInteger(scale) || scale < 0 || scale > 4) {
    throw new Error('Invalid currency precision');
  }
  if (amount.length > 40 || !/^\d+(?:\.\d+)?$/.test(amount)) {
    throw new Error('Invalid monetary amount');
  }
  const [whole, fraction = ''] = amount.split('.');
  if (fraction.length > scale) throw new Error('Amount exceeds currency precision');
  return BigInt(whole + fraction.padEnd(scale, '0'));
};

export type ExactMoneyEntry = {
  currency: string;
  amount: string;
  scale: number;
  type: 'income' | 'expense';
};

export const sumMoneyByCurrency = (entries: readonly ExactMoneyEntry[]) => {
  const balances = new Map<
    string,
    { scale: number; income: bigint; expense: bigint; balance: bigint }
  >();
  for (const entry of entries) {
    const code = legacyCurrency(entry.currency);
    const units = decimalToMinorUnits(entry.amount, entry.scale);
    const current = balances.get(code) ?? {
      scale: entry.scale,
      income: 0n,
      expense: 0n,
      balance: 0n,
    };
    if (current.scale !== entry.scale) throw new Error('Inconsistent currency precision');
    if (entry.type === 'income') current.income += units;
    else if (entry.type === 'expense') current.expense += units;
    else throw new Error('Invalid transaction type');
    current.balance = current.income - current.expense;
    balances.set(code, current);
  }
  return balances;
};

import { currencies } from '../constants/iso.json';
const scales = new Map(currencies.map(({ code, scale }) => [code, scale]));

export function currencyScale(code: string): number {
  const scale = scales.get(legacyCurrency(code));
  if (scale == null) throw new Error('Currency does not have an ISO minor unit.');
  return scale;
}

export function minorUnitsToDecimal(units: bigint | string, scale: number): string {
  if (!Number.isInteger(scale) || scale < 0 || scale > 4)
    throw new Error('Invalid currency precision');
  const value = BigInt(units);
  const digits = (value < 0n ? -value : value).toString().padStart(scale + 1, '0');
  return (
    (value < 0n ? '-' : '') +
    (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits)
  );
}

export type AmountEntry = CurrencyEntry & {
  amount?: string | number | null;
  amount_minor?: string | null;
  amount_scale?: number | null;
};
export function entryMinorUnits(entry: AmountEntry): bigint {
  const scale = currencyScale(legacyCurrency(entry.currency));
  if (entry.amount_minor != null) {
    if (entry.amount_scale !== scale || !/^\d+$/.test(entry.amount_minor))
      throw new Error('Invalid amount metadata');
    return BigInt(entry.amount_minor);
  }
  const raw = String(entry.amount ?? '');
  const [whole, fraction = ''] = raw.split('.');
  if (!/^\d+(\.\d+)?$/.test(raw)) throw new Error('Invalid monetary amount');
  const digits = fraction.replace(/0+$/, '');
  return decimalToMinorUnits(digits ? whole + '.' + digits : whole, scale);
}

export function entryDecimal(entry: AmountEntry): string {
  return minorUnitsToDecimal(entryMinorUnits(entry), currencyScale(legacyCurrency(entry.currency)));
}

export function inputAmount(input: string, code: string, locale?: string) {
  const scale = currencyScale(code);
  const separator = new Intl.NumberFormat(locale)
    .formatToParts(1.1)
    .find((p) => p.type === 'decimal')?.value;
  // No grouping separators in entry fields. A comma must never turn 1,23 into 123.
  const raw = input.trim();
  const normalized = separator && separator !== '.' ? raw.replace(separator, '.') : raw;
  const units = decimalToMinorUnits(normalized, scale);
  if (units <= 0n || units.toString().length > 26)
    throw new Error('Enter a positive amount within the ledger limit.');
  return {
    amount: Number(minorUnitsToDecimal(units, scale)),
    amount_minor: units.toString(),
    amount_scale: scale,
    currency: code,
  };
}

export function ledgerBalances(entries: readonly (AmountEntry & { type?: string })[]) {
  const result = new Map<string, { income: bigint; expense: bigint; balance: bigint }>();
  for (const e of entries) {
    const code = legacyCurrency(e.currency);
    const subtotal = result.get(code) ?? { income: 0n, expense: 0n, balance: 0n };
    const amount = entryMinorUnits(e);
    if (e.type === 'income' || e.type === 'in') subtotal.income += amount;
    else if (e.type === 'expense' || e.type === 'out') subtotal.expense += amount;
    else throw new Error('Unknown transaction type');
    subtotal.balance = subtotal.income - subtotal.expense;
    result.set(code, subtotal);
  }
  return result;
}
