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
