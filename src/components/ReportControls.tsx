import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { useQuery } from '@tanstack/react-query';
import ScreenHeader from './ScreenHeader';
import { useEntries } from '../hooks/useEntries';
import { useFinancePreferences } from '../hooks/useFinancePreferences';
import { useInternetStatus } from '../hooks/useInternetStatus';
import { indexLedger, type Ledger } from '../services/aggregates';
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
  const { ownerId, ready, error, preferences, categories } = useFinancePreferences();
  return (
    <SafeAreaView style={styles.frame} edges={['top', 'left', 'right']}>
      <ScreenHeader title={title} useSafeAreaPadding={false} />
      {error ? (
        <Text style={styles.error}>
          Unable to load account settings. Reopen the screen to retry.
        </Text>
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

  if (isLoading)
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

export function ReportChoices({
  label,
  options,
  selected,
  onSelect,
  format,
}: {
  label: string;
  options: readonly string[];
  selected: string;
  onSelect: (choice: string) => void;
  format?: (choice: string) => string;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.options}
    >
      {options.map((choice) => {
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
      })}
    </ScrollView>
  );
}

// Never fetch rates until a user opts in. Both screens use the same public
// cache, including when React Query's online manager considers the app offline.
export function useReportConversion(sources: string[], currency: string, locale: string) {
  const online = useInternetStatus();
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
    enabled,
    networkMode: 'always',
    retry: false,
    staleTime: REFRESH_AFTER,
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
        <Text style={styles.label}>Estimate in {currency} at current rates</Text>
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
  center: { padding: 24, alignItems: 'center' },
  error: { color: '#B91C1C', paddingVertical: 8, fontWeight: '600', textAlign: 'center' },
  options: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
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
