import dayjs from 'dayjs';
import { Conversion, makeConverter } from './exchangeRates';
import { currencyScale, legacyCurrency, minorUnitsToDecimal } from './money';
import { reportAmount, reportDate, ReportItem } from './report';

export interface AggregationOptions {
  signal?: AbortSignal;
  currency?: string;
  conversion?: Conversion;
  locale?: string;
}

const BATCH_SIZE = 1000;
const STAT_SAMPLES = 10000;
type Category = { units: bigint; count: number; id?: string | null };

function rank(map: Map<string, Category>, decimal: (units: bigint) => string) {
  const categories = [...map.entries()].sort(([, a], [, b]) =>
    a.units === b.units ? 0 : a.units > b.units ? -1 : 1
  );
  if (categories.length > 5) {
    const rest = categories.splice(4);
    let label = 'Other categories';
    while (map.has(label)) label += ' ·';
    categories.push([
      label,
      rest.reduce(
        (total, [, item]) => ({
          units: total.units + item.units,
          count: total.count + item.count,
        }),
        { units: 0n, count: 0 }
      ),
    ]);
  }
  return categories.map(([name, item]) => ({
    name,
    id: item.id,
    count: item.count,
    amount: decimal(item.units),
    value: Number(decimal(item.units)),
  }));
}

class AnalyticsCore {
  private totalIn = 0n;
  private totalOut = 0n;
  private maxIn = 0n;
  private maxOut = 0n;
  private count = 0;
  private mean = 0;
  private m2 = 0;
  private samples: number[] = [];
  private expenseCategories = new Map<string, Category>();
  private incomeCategories = new Map<string, Category>();
  private buckets = new Map<string, bigint>();
  private detected = new Set<string>();
  private currency?: string;
  private convert?: ReturnType<typeof makeConverter>;
  private unit: 'day' | 'month' | 'year';
  private pattern: string;

  constructor(
    private start: dayjs.Dayjs,
    private end: dayjs.Dayjs,
    private options: AggregationOptions
  ) {
    if (!start.isValid() || !end.isValid() || start.isAfter(end))
      throw new Error('Invalid date range');
    if (options.currency && options.conversion)
      throw new Error('Select either a currency or a conversion');
    this.currency =
      options.conversion?.currency ?? (options.currency && legacyCurrency(options.currency));
    if (options.conversion) this.convert = makeConverter(options.conversion);
    const days = end.diff(start, 'day');
    this.unit = days > 1095 ? 'year' : days > 60 ? 'month' : 'day';
    this.pattern = this.unit === 'year' ? 'YYYY' : this.unit === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD';
  }

  process(entry: ReportItem) {
    if (entry.deleted_at != null || entry.sync_status === 2) return;
    const date = reportDate(entry.date ?? entry.created_at);
    if (!date.isValid()) throw new Error('Invalid transaction date');
    if (date.isBefore(this.start) || date.isAfter(this.end)) return;
    const code = legacyCurrency(entry.currency);
    this.detected.add(code);
    if (this.options.currency && this.currency !== code) return;
    this.currency ??= code;
    if (!this.convert && code !== this.currency)
      throw new Error('Mixed currencies. Select a currency.');
    // Invalid or unpriced rows must abort the report, never yield a partial total.
    const { category, income, units } = reportAmount(entry);
    const value = this.convert ? this.convert(units, code) : units;
    const map = income ? this.incomeCategories : this.expenseCategories;
    // Group by the original label. Never borrow a color from a different
    // category that happened to receive the same name after a rename.
    const current = map.get(category) ?? { units: 0n, count: 0, id: entry.category_id };
    if (current.id !== entry.category_id) current.id = null;
    current.units += value;
    current.count++;
    map.set(category, current);

    if (income) {
      this.totalIn += value;
      if (value > this.maxIn) this.maxIn = value;
    } else {
      this.totalOut += value;
      if (value > this.maxOut) this.maxOut = value;
      const bucket = date.format(this.pattern);
      this.buckets.set(bucket, (this.buckets.get(bucket) ?? 0n) + value);
    }

    // Only descriptive statistics and plot coordinates use approximations.
    const sample = Number(value) / 10 ** currencyScale(this.currency);
    this.count++;
    const delta = sample - this.mean;
    this.mean += delta / this.count;
    this.m2 += delta * (sample - this.mean);
    const slot =
      this.count <= STAT_SAMPLES ? this.count - 1 : Math.floor(Math.random() * this.count);
    if (slot < STAT_SAMPLES) this.samples[slot] = sample;
  }

  finalize() {
    const currency = this.currency ?? legacyCurrency();
    const scale = currencyScale(currency);
    const decimal = (units: bigint) => minorUnitsToDecimal(units, scale);
    const days = BigInt(Math.max(1, this.end.diff(this.start, 'day') + 1));
    const net = this.totalIn - this.totalOut;
    const exact = {
      totalIn: decimal(this.totalIn),
      totalOut: decimal(this.totalOut),
      net: decimal(net),
      maxIncome: decimal(this.maxIn),
      maxExpense: decimal(this.maxOut),
      avgPerDay: decimal((this.totalOut + days / 2n) / days),
    };

    const label = new Intl.DateTimeFormat(
      this.options.locale,
      this.unit === 'year'
        ? { year: 'numeric' }
        : this.unit === 'month'
          ? { year: '2-digit', month: 'short' }
          : { month: 'short', day: 'numeric' }
    );
    const dailyTrend = [];
    for (
      let day = this.start.startOf(this.unit);
      !day.isAfter(this.end);
      day = day.add(1, this.unit)
    ) {
      const date = day.format(this.pattern);
      const amount = decimal(this.buckets.get(date) ?? 0n);
      dailyTrend.push({ date, label: label.format(day.toDate()), amount, value: Number(amount) });
    }
    const samples = this.samples.sort((a, b) => a - b);
    const mid = Math.floor(samples.length / 2);
    const median = !samples.length
      ? 0
      : samples.length % 2
        ? samples[mid]
        : (samples[mid - 1] + samples[mid]) / 2;
    return {
      currency,
      detectedCurrencies: [...this.detected],
      count: this.count,
      skipped: 0,
      exact,
      totalIn: Number(exact.totalIn),
      totalOut: Number(exact.totalOut),
      net: Number(exact.net),
      avgPerDay: Number(exact.avgPerDay),
      maxIncome: Number(exact.maxIncome),
      maxExpense: Number(exact.maxExpense),
      savingsRate: this.totalIn ? Number((net * 10000n) / this.totalIn) / 100 : 0,
      mean: this.mean,
      median,
      stddev: this.count > 1 ? Math.sqrt(this.m2 / (this.count - 1)) : 0,
      dailyTrend,
      pieData: rank(this.expenseCategories, decimal),
      incomeData: rank(this.incomeCategories, decimal),
    };
  }
}

export type StatResult = ReturnType<AnalyticsCore['finalize']>;

export const aggregateFromPages = async (
  pages: AsyncIterable<readonly ReportItem[]> | Iterable<readonly ReportItem[]>,
  start: dayjs.Dayjs,
  end: dayjs.Dayjs,
  options: AggregationOptions = {}
): Promise<StatResult> => {
  const engine = new AnalyticsCore(start, end, options);
  let processed = 0;
  for await (const page of pages) {
    for (const entry of page) {
      if (options.signal?.aborted) throw new Error('Aborted');
      engine.process(entry);
      if (++processed % BATCH_SIZE === 0)
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }
  if (options.signal?.aborted) throw new Error('Aborted');
  return engine.finalize();
};

export const aggregateForRange = (
  entries: readonly ReportItem[],
  start: dayjs.Dayjs,
  end: dayjs.Dayjs,
  opts?: AggregationOptions
) => aggregateFromPages([entries], start, end, opts);

export default { aggregateForRange, aggregateFromPages };
