import { decimalToMinorUnits, requireSingleCurrency, sumMoneyByCurrency } from '../src/utils/money';

test('preserves legacy INR and rejects ambiguous currency totals', () => {
  expect(requireSingleCurrency([{}, { currency: 'inr' }])).toBe('INR');
  expect(requireSingleCurrency([{ currency: 'USD' }])).toBe('USD');
  expect(() => requireSingleCurrency([{}, { currency: 'USD' }])).toThrow('Mixed currencies');
  expect(() => requireSingleCurrency([{ currency: '' }])).toThrow('Invalid currency');
});

test('parses exact monetary values at the supplied currency precision', () => {
  expect(decimalToMinorUnits('0.10', 2)).toBe(10n);
  expect(decimalToMinorUnits('150', 0)).toBe(150n);
  expect(decimalToMinorUnits('1.234', 3)).toBe(1234n);
  expect(decimalToMinorUnits('9007199254740993.01', 2)).toBe(900719925474099301n);
  expect(() => decimalToMinorUnits('1.234', 2)).toThrow('precision');
  expect(() => decimalToMinorUnits('1e2', 2)).toThrow('Invalid monetary amount');
});

test('keeps exact balances separate by currency', () => {
  const balances = sumMoneyByCurrency([
    { currency: 'INR', amount: '0.10', scale: 2, type: 'income' },
    { currency: 'INR', amount: '0.20', scale: 2, type: 'income' },
    { currency: 'INR', amount: '0.01', scale: 2, type: 'expense' },
    { currency: 'JPY', amount: '100', scale: 0, type: 'income' },
    { currency: 'KWD', amount: '1.234', scale: 3, type: 'expense' },
  ]);
  expect(balances.get('INR')?.balance).toBe(29n);
  expect(balances.get('JPY')?.balance).toBe(100n);
  expect(balances.get('KWD')?.balance).toBe(-1234n);
});
