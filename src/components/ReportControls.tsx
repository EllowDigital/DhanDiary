import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import dayjs from 'dayjs';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import ScreenHeader from './ScreenHeader';
import CategoryPickerModal from './CategoryPickerModal';
import { useEntries } from '../hooks/useEntries';
import { useFinancePreferences } from '../hooks/useFinancePreferences';
import { useInternetStatus } from '../hooks/useInternetStatus';
import { indexLedger, selectPeriod, type Ledger } from '../services/aggregates';
import {
  loadExchangeRates,
  RateUnavailable,
  REFRESH_AFTER,
  usedRates,
} from '../utils/exchangeRates';
import { colors } from '../utils/design';
import type { CategoryRow } from '../db/categories';

export type ReportProps = {
  ledger: Ledger;
  owner: string;
  preferences: ReturnType<typeof useFinancePreferences>['preferences'];
  categories: CategoryRow[];
};

export function ReportFrame({
  title,
  screen: Screen,
}: {
  title: string;
  screen: React.ComponentType<ReportProps>;
}) {
  const { ownerId, ready, error, preferences, categories, retry } = useFinancePreferences();
  return (
    <SafeAreaView style={styles.frame}>
      <ScreenHeader title={title} useSafeAreaPadding={false} />
      {error ? (
        <View style={styles.center}>
          <Text style={styles.error}>Unable to load account settings.</Text>
          <Pressable accessibilityRole="button" onPress={() => void retry()} style={styles.action}>
            <Text style={styles.link}>Retry</Text>
          </Pressable>
        </View>
      ) : !ready || !ownerId ? (
        <ActivityIndicator accessibilityLabel="Opening account" color={colors.primary} />
      ) : (
        <AccountReport
          key={ownerId}
          owner={ownerId}
          preferences={preferences}
          categories={categories}
          screen={Screen}
        />
      )}
    </SafeAreaView>
  );
}

// An account switch also unmounts any in-flight calculation and share action.
function AccountReport({
  screen: Screen,
  ...props
}: Omit<ReportProps, 'ledger'> & { screen: React.ComponentType<ReportProps> }) {
  const { entries, error, isLoading, refetch } = useEntries(props.owner);
  const ledger = useMemo(() => {
    try {
      return entries && indexLedger(props.owner, entries);
    } catch {
      return null;
    }
  }, [entries, props.owner]);

  if (isLoading || (entries == null && !error))
    return <ActivityIndicator accessibilityLabel="Reading transactions" color={colors.primary} />;
  if (error || !ledger)
    return (
      <View style={styles.center}>
        <Text style={styles.error}>Unable to read this account’s transactions.</Text>
        <Pressable accessibilityRole="button" onPress={() => void refetch()} style={styles.action}>
          <Text style={styles.link}>Retry</Text>
        </Pressable>
      </View>
    );
  return <Screen ledger={ledger} {...props} />;
}

export function ReportChoices<T extends string>({
  label,
  options,
  selected,
  onSelect,
  format,
  wrap = false,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (choice: T) => void;
  format?: (choice: T) => string;
  wrap?: boolean;
}) {
  const buttons = options.map((choice) => {
    const active = choice === selected;
    const text = format ? format(choice) : choice;
    return (
      <Pressable
        key={choice}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={label + ', ' + text}
        style={[styles.choice, active && styles.active]}
        onPress={() => onSelect(choice)}
      >
        <Text style={[styles.choiceText, active && styles.selected]}>{text}</Text>
      </Pressable>
    );
  });
  if (wrap) return <View style={[styles.options, styles.wrap]}>{buttons}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.options}>
      {buttons}
    </ScrollView>
  );
}

const periods = ['7 days', '30 days', 'Day', 'Week', 'Month', 'Year', 'Custom', 'All'] as const;
type Period = (typeof periods)[number];
const units = { Day: 'day', Week: 'week', Month: 'month', Year: 'year' } as const;

// Roll relative ranges forward at midnight and on returning to this screen.
function useToday() {
  const [today, setToday] = useState(() => dayjs().startOf('day'));
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout>;
      const update = () => {
        const now = dayjs();
        setToday((before) => (before.isSame(now, 'day') ? before : now.startOf('day')));
        timer = setTimeout(update, now.endOf('day').diff(now) + 100);
      };
      update();
      return () => clearTimeout(timer);
    }, [])
  );
  return today;
}

export function useReportPeriod(ledger: Ledger, locale: string, initial: Period) {
  const today = useToday();
  const [mode, setMode] = useState<Period>(initial);
  const [anchor, setAnchor] = useState<dayjs.Dayjs>();
  const [from, setFrom] = useState(() => today.startOf('month'));
  const [to, setTo] = useState(today);
  const [picking, setPicking] = useState<'From' | 'To'>();
  const [category, setCategory] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const unit = mode in units ? units[mode as keyof typeof units] : undefined;
  const pivot = anchor ?? today;
  const { start, end } = useMemo(() => {
    if (unit) return { start: pivot.startOf(unit), end: pivot.endOf(unit) };
    if (mode === 'All')
      return { start: ledger.earliest.startOf('day'), end: ledger.latest.endOf('day') };
    if (mode === 'Custom') return { start: from.startOf('day'), end: to.endOf('day') };
    return { start: today.subtract(mode === '7 days' ? 6 : 29, 'day'), end: today.endOf('day') };
  }, [unit, pivot, mode, ledger.earliest, ledger.latest, from, to, today]);
  const period = useMemo(
    () => selectPeriod(ledger, start, end, category),
    [ledger, start, end, category]
  );
  const dates = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
    [locale]
  );
  const date = (value: dayjs.Dayjs) => dates.format(value.toDate());
  const label =
    mode === 'All'
      ? 'All time'
      : start.isSame(end, 'day')
        ? date(start)
        : date(start) + ' – ' + date(end);
  const jumps = useMemo(
    () =>
      mode === 'Month'
        ? ledger.months
        : mode === 'Year'
          ? [...new Set(ledger.months.map((m) => m.slice(0, 4)))]
          : [],
    [ledger.months, mode]
  );
  const jumpLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        ...(mode === 'Month' ? { month: 'short' as const } : {}),
      }),
    [mode, locale]
  );
  const jumpDate = (value: string) => dayjs(value + (mode === 'Year' ? '-01-01' : '-01'));
  const controls = (
    <View style={styles.group}>
      <ReportChoices<Period>
        wrap
        label="Period"
        options={periods}
        selected={mode}
        onSelect={(choice) => {
          setMode(choice);
          setAnchor(undefined);
          setPicking(undefined);
        }}
      />
      {mode === 'Custom' ? (
        <View style={styles.row}>
          {(['From', 'To'] as const).map((field) => (
            <Pressable
              key={field}
              accessibilityRole="button"
              style={styles.date}
              onPress={() => setPicking(field)}
            >
              <Text style={styles.note}>{field}</Text>
              <Text style={styles.link}>{date(field === 'From' ? from : to)}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.row}>
          {unit && (
            <Pressable
              style={styles.arrow}
              accessibilityRole="button"
              accessibilityLabel={'Previous ' + unit}
              onPress={() => setAnchor(pivot.subtract(1, unit))}
            >
              <MaterialIcon name="chevron-left" color={colors.primary} size={24} />
            </Pressable>
          )}
          <Text style={[styles.label, styles.period]}>{label}</Text>
          {unit && (
            <Pressable
              style={styles.arrow}
              accessibilityRole="button"
              accessibilityLabel={'Next ' + unit}
              onPress={() => setAnchor(pivot.add(1, unit))}
            >
              <MaterialIcon name="chevron-right" color={colors.primary} size={24} />
            </Pressable>
          )}
        </View>
      )}
      {jumps.length > 1 && (
        <ReportChoices
          label={mode}
          options={jumps}
          selected={start.format(mode === 'Month' ? 'YYYY-MM' : 'YYYY')}
          format={(value) => jumpLabel.format(jumpDate(value).toDate())}
          onSelect={(value) => setAnchor(jumpDate(value))}
        />
      )}
      {picking && (
        <DateTimePicker
          mode="date"
          value={(picking === 'From' ? from : to).toDate()}
          onDismiss={() => setPicking(undefined)}
          onValueChange={(_, selected) => {
            const day = dayjs(selected).startOf('day');
            if (picking === 'From' || day.isBefore(from)) setFrom(day);
            if (picking === 'To' || day.isAfter(to)) setTo(day);
            setPicking(undefined);
          }}
        />
      )}
      {ledger.labels.length > 0 && (
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            style={[styles.check, styles.grow]}
            onPress={() => setChoosing(true)}
          >
            <MaterialIcon name="category" size={20} color={colors.primary} />
            <Text style={styles.label}>{category ?? 'All categories'}</Text>
            <MaterialIcon name="expand-more" size={22} color={colors.muted} />
          </Pressable>
          {category && (
            <Pressable
              style={styles.arrow}
              accessibilityLabel="Clear category filter"
              accessibilityRole="button"
              onPress={() => setCategory(undefined)}
            >
              <MaterialIcon name="close" size={20} color={colors.primary} />
            </Pressable>
          )}
        </View>
      )}
      {choosing && (
        <CategoryPickerModal
          visible
          categories={ledger.labels}
          selected={category}
          title="Filter by category"
          onSelect={(value) => {
            setCategory(value);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </View>
  );
  return { ...period, start, end, label: category ? label + ' · ' + category : label, controls };
}

// Never fetch rates until a user opts in. Both screens use the same public
// cache, including when React Query's online manager considers the app offline.
export function useReportConversion(sources: string[], currency: string, locale: string) {
  const online = useInternetStatus();
  const focused = useIsFocused();
  const [estimate, setEstimate] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const refresh = useRef(false);
  const available = sources.some((code) => code !== currency);
  const enabled = estimate && available;
  const query = useQuery({
    queryKey: ['reference-rates', online],
    queryFn: () => {
      const force = refresh.current;
      refresh.current = false;
      return loadExchangeRates(online, force);
    },
    enabled: enabled && focused,
    networkMode: 'always',
    retry: false,
    staleTime: REFRESH_AFTER,
    refetchInterval: enabled && focused ? REFRESH_AFTER : false,
  });

  const result = useMemo(() => {
    if (!enabled || query.isFetching) return {};
    if (!query.data || query.error) return { error: new RateUnavailable().message };
    const conversion = { currency, rates: query.data };
    try {
      return { conversion, quotes: usedRates(conversion, sources) };
    } catch (error) {
      return {
        error: error instanceof RateUnavailable ? error.message : new RateUnavailable().message,
      };
    }
  }, [enabled, currency, sources, query.data, query.isFetching, query.error]);
  const rates = result.conversion?.rates;

  const controls = available ? (
    <View>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: enabled }}
        style={styles.check}
        onPress={() => setEstimate(!estimate)}
      >
        <MaterialIcon
          name={enabled ? 'check-box' : 'check-box-outline-blank'}
          size={24}
          color={colors.primary}
        />
        <Text style={styles.label}>
          Estimate {sources.length > 1 ? 'all currencies' : sources[0]} in {currency} at current
          rates
        </Text>
      </Pressable>
      {enabled &&
        (result.error ? (
          <View>
            <Text accessibilityRole="alert" style={styles.error}>
              {result.error}
            </Text>
            {online && (
              <Pressable
                accessibilityRole="button"
                style={styles.action}
                onPress={() => {
                  refresh.current = true;
                  void query.refetch();
                }}
              >
                <Text style={styles.link}>Refresh rates</Text>
              </Pressable>
            )}
          </View>
        ) : rates ? (
          <View>
            <Text style={styles.note}>
              Frankfurter · {rates.cached ? 'Cached' : 'Retrieved'}{' '}
              {new Date(rates.fetchedAt).toLocaleString(locale)}. Each transaction is rounded
              separately.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              style={styles.action}
              onPress={() => setExpanded(!expanded)}
            >
              <Text style={styles.link}>{expanded ? 'Hide' : 'View'} reference rates</Text>
            </Pressable>
            {expanded &&
              result.quotes?.map(({ code, date, rate }) => (
                <Text key={code} style={styles.note}>
                  1 EUR = {rate} {code} · {date}
                </Text>
              ))}
          </View>
        ) : (
          <ActivityIndicator accessibilityLabel="Checking rates" color={colors.primary} />
        ))}
    </View>
  ) : null;
  return { controls, conversion: result.conversion, pending: enabled && !rates, enabled };
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.background },
  grow: { flex: 1 },
  group: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrow: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  period: { textAlign: 'center', paddingVertical: 6 },
  date: {
    flex: 1,
    minHeight: 48,
    padding: 10,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
  },
  center: { padding: 24, alignItems: 'center' },
  error: { color: '#B91C1C', paddingVertical: 8, fontWeight: '600', textAlign: 'center' },
  options: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  wrap: { flexWrap: 'wrap' },
  choice: {
    borderRadius: 18,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderColor: colors.border,
    borderWidth: 1,
    backgroundColor: colors.card,
  },
  active: { borderColor: colors.primary, backgroundColor: colors.primary },
  choiceText: { fontSize: 14, fontWeight: '600', color: colors.strongMuted },
  selected: { color: colors.white },
  check: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  label: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.strongMuted },
  note: { fontSize: 13, lineHeight: 19, color: colors.subtleText },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: colors.primary, fontWeight: '700' },
});
