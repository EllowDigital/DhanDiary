import AsyncStorage from '@react-native-async-storage/async-storage';
import { currencyScale } from './money';

// Fetch a public, unfiltered feed. No account, currencies, transaction dates or
// amounts leave the device. CSV keeps all published decimal digits intact.
export const RATE_SOURCE = 'https://api.frankfurter.dev/v2/rates.csv?base=eur';
const CACHE_KEY = 'fx.frankfurter.v2.eur';
const DAY = 86_400_000;
export const REFRESH_AFTER = 6 * 3_600_000;
const MAX_AGE = 7 * DAY;

type Quote = { date: string; rate: string };
export type ExchangeRates = {
  source: typeof RATE_SOURCE;
  fetchedAt: string;
  quotes: Record<string, Quote>;
  cached: boolean;
};
export type Conversion = { currency: string; rates: ExchangeRates };

export class RateUnavailable extends Error {
  constructor(currency?: string) {
    super(
      currency
        ? `No recent rate for ${currency}. Choose a single currency or turn off conversion.`
        : 'Rates are unavailable. Try again online or turn off conversion.'
    );
  }
}

const validRate = (rate: string) => /^\d{1,12}(?:\.\d{1,18})?$/.test(rate) && /[1-9]/.test(rate);

export function parseRates(csv: string, fetchedAt: string, cached = false): ExchangeRates {
  if (
    typeof csv !== 'string' ||
    csv.length > 100_000 ||
    !Number.isFinite(Date.parse(fetchedAt)) ||
    new Date(fetchedAt).toISOString() !== fetchedAt
  ) {
    throw new RateUnavailable();
  }
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== 'date,base,quote,rate') throw new RateUnavailable();
  const quotes: Record<string, Quote> = {};
  for (const line of lines) {
    const [date, base, code, rate, ...extra] = line.split(',');
    // The feed may also include non-ISO assets and discontinued currencies.
    if (
      base !== 'EUR' ||
      !/^[A-Z]{3}$/.test(code) ||
      code === 'EUR' ||
      extra.length ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      date > fetchedAt.slice(0, 10) ||
      !validRate(rate)
    )
      continue;
    if (quotes[code]) throw new RateUnavailable();
    quotes[code] = { date, rate };
  }
  if (!Object.keys(quotes).length) throw new RateUnavailable();
  return { source: RATE_SOURCE, fetchedAt, cached, quotes };
}

const recent = (when: string, now = Date.now()) => {
  const age = now - Date.parse(when);
  return age >= 0 && age <= MAX_AGE;
};

export async function loadExchangeRates(online: boolean, refresh = false): Promise<ExchangeRates> {
  let prior: ExchangeRates | undefined;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw) {
      const { source, fetchedAt, csv } = JSON.parse(raw);
      if (source === RATE_SOURCE && recent(fetchedAt)) {
        prior = parseRates(csv, fetchedAt, true);
        if (!refresh && Date.now() - Date.parse(fetchedAt) < REFRESH_AFTER) return prior;
      }
    }
  } catch {
    // A corrupt cache is never used as a conversion source.
  }
  if (online) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(RATE_SOURCE, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new RateUnavailable();
      const csv = await response.text();
      const fetchedAt = new Date().toISOString();
      const rates = parseRates(csv, fetchedAt);
      if (!Object.values(rates.quotes).some(({ date }) => recent(date)))
        throw new RateUnavailable();
      // Cache the exact published values and retrieval metadata before using them.
      await AsyncStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ source: RATE_SOURCE, fetchedAt, csv })
      );
      return rates;
    } catch {
      // Fall back only to dated cached data. Per-quote expiry is checked below.
    } finally {
      clearTimeout(timeout);
    }
  }
  if (prior) return prior;
  throw new RateUnavailable();
}

function quoteFor(rates: ExchangeRates, currency: string): Quote {
  const quote = rates.quotes[currency];
  if (!quote || !recent(quote.date) || !validRate(quote.rate)) {
    throw new RateUnavailable(currency);
  }
  return quote;
}

// Rates quote units per EUR. EUR is the denominator, never a substitute
// for a missing quote. Calculate exact rational cross rates, rounding once
// per transaction to nearest destination minor unit (ties away from zero).
export function makeConverter({ currency, rates }: Conversion) {
  if (rates.source !== RATE_SOURCE || !recent(rates.fetchedAt)) throw new RateUnavailable();
  const targetScale = currencyScale(currency);
  const ratios = new Map<string, { numerator: bigint; denominator: bigint }>();
  const parts = (code: string) => {
    if (code === 'EUR') return [1n, 1n] as const;
    const { rate } = quoteFor(rates, code);
    const [whole, fraction = ''] = rate.split('.');
    return [BigInt(whole + fraction), 10n ** BigInt(fraction.length)] as const;
  };
  return (units: bigint, source: string): bigint => {
    if (source === currency) return units;
    let ratio = ratios.get(source);
    if (!ratio) {
      const [a, b] = parts(source);
      const [c, d] = parts(currency);
      ratio = {
        numerator: c * b * 10n ** BigInt(targetScale),
        denominator: a * d * 10n ** BigInt(currencyScale(source)),
      };
      ratios.set(source, ratio);
    }
    const { numerator, denominator } = ratio;
    const amount = ((units < 0n ? -units : units) * numerator + denominator / 2n) / denominator;
    return units < 0n ? -amount : amount;
  };
}

// Retain only the observations needed to reproduce this specific report.
export function usedRates({ currency, rates }: Conversion, sources: string[]) {
  if (!sources.some((code) => code !== currency)) return [];
  if (rates.source !== RATE_SOURCE || !recent(rates.fetchedAt)) throw new RateUnavailable();
  const codes = Array.from(new Set([...sources, currency])).sort();
  return codes
    .filter((code) => code !== 'EUR')
    .map((code) => ({
      code,
      ...quoteFor(rates, code),
    }));
}
