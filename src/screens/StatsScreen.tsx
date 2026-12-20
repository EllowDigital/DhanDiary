import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import {
  ReportChoices,
  ReportFrame,
  type ReportProps,
  useReportConversion,
  useReportPeriod,
} from '../components/ReportControls';
import DailyTrendChart from '../components/charts/DailyTrendChart';
import { aggregateWithPreferSummary } from '../services/aggregates';
import type { StatResult } from '../utils/asyncAggregator';
import { waitForIdle } from '../utils/background';
import { colors } from '../utils/design';
import { formatLedgerAmount } from '../utils/financePreferences';

const palette = [colors.primary, '#059669', '#D97706', '#7C3AED', '#64748B'];

function Breakdown({
  stats,
  categories,
  locale,
}: {
  stats: StatResult;
  categories: ReportProps['categories'];
  locale: string;
}) {
  const [choice, setChoice] = useState<'Income' | 'Expenses'>();
  const mode = choice ?? (stats.pieData.length ? 'Expenses' : 'Income');
  const expense = mode === 'Expenses';
  const total = expense ? stats.totalOut : stats.totalIn;
  const items = expense ? stats.pieData : stats.incomeData;
  const byId = useMemo(() => new Map(categories.map((row) => [row.id, row])), [categories]);
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const circumference = Math.PI * 116;
  let offset = 0;
  const slices = items.map((item, i) => {
    const category = item.id ? byId.get(item.id) : undefined;
    const color = category?.color || palette[i % palette.length];
    const fraction = total ? item.value / total : 0;
    const start = offset;
    offset += fraction * circumference;
    return { ...item, color, fraction, start };
  });

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>
        By category
      </Text>
      <ReportChoices<'Expenses' | 'Income'>
        label="Category totals"
        options={['Expenses', 'Income']}
        selected={mode}
        onSelect={setChoice}
      />
      {total > 0 && (
        <View style={styles.ring}>
          <Svg width={160} height={160}>
            {slices.map((item) =>
              item.fraction > 0 ? (
                <Circle
                  key={item.name}
                  cx={80}
                  cy={80}
                  r={58}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={25}
                  strokeDasharray={[item.fraction * circumference, circumference]}
                  strokeDashoffset={-item.start}
                  transform="rotate(-90 80 80)"
                />
              ) : null
            )}
          </Svg>
          <View style={styles.center}>
            <Text style={styles.code}>{stats.currency}</Text>
          </View>
        </View>
      )}
      {!items.length ? (
        <Text style={styles.note}>No {mode.toLowerCase()} for this period.</Text>
      ) : (
        <>
          {slices.map((item) => (
            <View style={styles.category} key={item.name} accessible>
              <View style={styles.categoryLabel}>
                <View style={[styles.dot, { backgroundColor: item.color }]} />
                <Text style={styles.categoryName}>{item.name}</Text>
              </View>
              <Text style={styles.amount}>
                {formatLedgerAmount(item.amount, stats.currency, locale)}
              </Text>
              <Text style={styles.note}>
                {percent.format(item.fraction)} · {item.count.toLocaleString(locale)}{' '}
                {item.count === 1 ? 'transaction' : 'transactions'}
              </Text>
            </View>
          ))}
          <Text style={styles.note}>
            Grouped by the original category name. Use the category filter to see an individual
            total.
          </Text>
        </>
      )}
    </View>
  );
}

function Summary({
  stats,
  locale,
  categories,
  estimated,
}: {
  stats: StatResult;
  locale: string;
  categories: ReportProps['categories'];
  estimated: boolean;
}) {
  const { currency, exact } = stats;
  const money = (value: string) => formatLedgerAmount(value, currency, locale);
  const savings = stats.totalIn
    ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(
        stats.savingsRate / 100
      )
    : '—';
  return (
    <>
      <View style={styles.card}>
        <Text style={styles.note}>
          {estimated ? 'Estimated net balance' : 'Net balance'} · {currency}
        </Text>
        <Text style={[styles.balance, exact.net.startsWith('-') ? styles.red : styles.green]}>
          {money(exact.net)}
        </Text>
        <View style={styles.pair}>
          <View style={styles.column}>
            <Text style={styles.note}>Income</Text>
            <Text style={[styles.amount, styles.green]}>{money(exact.totalIn)}</Text>
          </View>
          <View style={styles.column}>
            <Text style={styles.note}>Expenses</Text>
            <Text style={[styles.amount, styles.red]}>{money(exact.totalOut)}</Text>
          </View>
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          {estimated ? 'Estimated activity' : 'Activity'}
        </Text>
        {[
          ['Transactions', stats.count.toLocaleString(locale)],
          ['Savings rate', savings],
          ['Largest income', money(exact.maxIncome)],
          ['Largest expense', money(exact.maxExpense)],
          ['Daily spending', money(exact.avgPerDay)],
        ].map(([label, value]) => (
          <View key={label} style={styles.metric} accessible>
            <Text style={styles.note}>{label}</Text>
            <Text style={styles.amount}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          {estimated ? 'Estimated spending' : 'Spending trend'} · {currency}
        </Text>
        {stats.pieData.length ? (
          <DailyTrendChart data={stats.dailyTrend} locale={locale} currency={currency} />
        ) : (
          <Text style={styles.note}>No expenses for this period.</Text>
        )}
      </View>
      <Breakdown stats={stats} categories={categories} locale={locale} />
    </>
  );
}

function Analytics({ ledger, owner, preferences, categories }: ReportProps) {
  const { currency: preferred, reportingCurrency, locale } = preferences;
  const period = useReportPeriod(ledger, locale, '7 days');
  const { start, end, entries, currencies } = period;
  const [chosen, setChosen] = useState<string>();
  const currency =
    chosen && currencies.includes(chosen)
      ? chosen
      : currencies.includes(preferred)
        ? preferred
        : currencies[0];
  const fx = useReportConversion(currencies, reportingCurrency, locale);
  const [retry, setRetry] = useState(0);
  const request = useMemo(() => {
    if (!entries.length || fx.pending) return null;
    return {
      owner,
      start,
      end,
      entries,
      locale,
      currency: fx.conversion ? undefined : currency,
      conversion: fx.conversion,
    };
  }, [owner, start, end, entries, locale, fx.pending, fx.conversion, currency, retry]);
  // Match results to their whole request so a filter change never shows an
  // earlier balance under a new period, currency or conversion label.
  const [result, setResult] = useState<{ request: typeof request; stats?: StatResult }>();
  useEffect(() => {
    if (!request) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function load(query: NonNullable<typeof request>) {
      try {
        await waitForIdle();
        if (signal.aborted) return;
        const stats = await aggregateWithPreferSummary(query.owner, query.start, query.end, {
          entries: query.entries,
          currency: query.currency,
          conversion: query.conversion,
          locale: query.locale,
          signal,
        });
        if (!signal.aborted) setResult({ request: query, stats });
      } catch {
        if (!signal.aborted) setResult({ request: query });
      }
    }
    void load(request);
    return () => controller.abort();
  }, [request]);

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.card}>
        {period.controls}
        {!fx.enabled && currencies.length > 1 && (
          <ReportChoices
            label="Original currency"
            options={currencies}
            selected={currency}
            onSelect={setChosen}
          />
        )}
        {fx.controls}
      </View>
      {!entries.length ? (
        <View style={styles.card}>
          <Text style={styles.heading}>No matching transactions</Text>
          <Text style={styles.note}>Choose another period or category to see activity.</Text>
        </View>
      ) : !request ? null : result?.request !== request ? (
        <ActivityIndicator color={colors.primary} accessibilityLabel="Calculating totals" />
      ) : !result.stats ? (
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="alert">
            Unable to calculate this report
          </Text>
          <Text style={styles.note}>Check the selected dates, amounts and currencies.</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.retry}
            onPress={() => setRetry((value) => value + 1)}
          >
            <Text style={styles.link}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <Summary
          stats={result.stats}
          locale={locale}
          categories={categories}
          estimated={fx.enabled}
        />
      )}
    </ScrollView>
  );
}

export default function StatsScreen() {
  return <ReportFrame title="Analytics" screen={Analytics} />;
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: 16,
    paddingBottom: 48,
    gap: 16,
  },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 16,
    gap: 8,
  },
  heading: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 4 },
  note: { color: colors.subtleText, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  balance: { fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: 14,
    marginTop: 6,
  },
  column: { flexGrow: 1, flexBasis: 140, gap: 4 },
  amount: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: colors.text,
    flexShrink: 1,
  },
  red: { color: '#B91C1C' },
  green: { color: '#047857' },
  metric: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
  },
  category: { borderBottomWidth: 1, borderBottomColor: colors.divider, paddingVertical: 8, gap: 4 },
  categoryLabel: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  categoryName: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.strongMuted },
  dot: { width: 12, height: 12, borderRadius: 6 },
  ring: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  center: { position: 'absolute' },
  code: { fontWeight: '800', fontSize: 18, color: colors.strongMuted },
  retry: { minHeight: 44, justifyContent: 'center' },
  link: { fontWeight: '700', color: colors.primary },
});
