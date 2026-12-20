import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import CategoryPickerModal from '../components/CategoryPickerModal';
import { ReportChoices } from '../components/ReportControls';
import ScreenHeader from '../components/ScreenHeader';
import TransactionCard from '../components/TransactionCard';
import { useToast } from '../context/ToastContext';
import { useEntries } from '../hooks/useEntries';
import { useFinancePreferences } from '../hooks/useFinancePreferences';
import type { LocalEntry } from '../db/entries';
import type { CategoryRow } from '../db/categories';
import { ensureCategory } from '../constants/categories';
import { colors } from '../utils/design';
import { currencyOf } from '../utils/financePreferences';
import {
  accountEntries,
  applyTimeframeFilter,
  categoryIndex,
  entryDateFormatter,
  formatUnits,
  selectEntriesByType,
  sortEntriesByMode,
  summarizeByCurrency,
  type CurrencySummary,
  type EntrySortMode,
  type EntryTimeframe,
} from '../utils/entryFilters';

type Flow = 'in' | 'out' | 'all';
type Routes = { AddEntry: { local_id?: string; type?: 'in' | 'out'; currency?: string } };
const titles = { in: 'Income', out: 'Expenses', all: 'History' };
const periods = {
  all: 'All time',
  '7d': 'Last 7 days',
  month: 'This month',
  '30d': 'Last 30 days',
};
const labels = { in: 'Total received', out: 'Total spent', all: 'Net balance' };

function SummaryCard({
  summary,
  flow,
  locale,
  width,
}: {
  summary: CurrencySummary;
  flow: Flow;
  locale: string;
  width?: number;
}) {
  const { currency, income, expense, topCategory, count, average } = summary;
  const money = (value: bigint) => formatUnits(value, currency, locale);
  const isHistory = flow === 'all';
  const total = isHistory ? income - expense : flow === 'in' ? income : expense;
  const color =
    flow === 'out' || total < 0n ? '#B42318' : flow === 'in' ? '#107048' : colors.primary;
  return (
    <View style={[styles.summary, width ? { width } : undefined]}>
      <View style={styles.summaryHeader}>
        <Text style={styles.summaryLabel}>{labels[flow]}</Text>
        <Text style={styles.count}>
          {count.toLocaleString(locale)} {count === 1 ? 'entry' : 'entries'}
        </Text>
      </View>
      <Text style={[styles.total, { color }]}>{money(total)}</Text>
      <View style={styles.figures}>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>{isHistory ? 'Income' : 'Average'}</Text>
          <Text style={styles.metricValue}>{money(isHistory ? income : average)}</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>
            {isHistory ? 'Expenses' : flow === 'in' ? 'Top source' : 'Top spending'}
          </Text>
          <Text style={styles.metricValue}>{isHistory ? money(expense) : topCategory}</Text>
        </View>
      </View>
    </View>
  );
}

function Retry({ message, onPress }: { message: string; onPress: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.error} accessibilityRole="alert">
        {message}
      </Text>
      <TouchableOpacity style={styles.button} accessibilityRole="button" onPress={onPress}>
        <Text style={styles.buttonText}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}

// Key the list by owner so a session change also discards filters, notes and row callbacks.
export function TransactionListScreen({ flow }: { flow: Flow }) {
  const { ownerId, ready, error, retry, preferences, categories } = useFinancePreferences();
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" />
      <ScreenHeader title={titles[flow]} useSafeAreaPadding={false} />
      {error ? (
        <Retry message="Unable to open account settings." onPress={() => void retry()} />
      ) : !ready || !ownerId ? (
        <ActivityIndicator color={colors.primary} accessibilityLabel="Opening account" />
      ) : (
        <AccountList
          key={ownerId}
          owner={ownerId}
          flow={flow}
          locale={preferences.locale}
          categories={categories}
        />
      )}
    </SafeAreaView>
  );
}

function AccountList({
  owner,
  flow,
  locale,
  categories,
}: {
  owner: string;
  flow: Flow;
  locale: string;
  categories: CategoryRow[];
}) {
  const { entries, isLoading, error, refetch, deleteEntry } = useEntries(owner);
  const rows = useMemo(() => accountEntries(owner, entries), [owner, entries]);
  const navigation = useNavigation<NavigationProp<Routes>>();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = Math.max(180, Math.min(340, width - insets.left - insets.right - 66));
  const [timeframe, setTimeframe] = useState<EntryTimeframe>('all');
  const [sort, setSort] = useState<EntrySortMode>('recent');
  const [category, setCategory] = useState<string>();
  const [currency, setCurrency] = useState('all');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search.trim().toLowerCase());
  const [today, setToday] = useState(Date.now);
  useFocusEffect(
    useCallback(() => {
      setToday(Date.now());
    }, [])
  );

  const categoryById = useMemo(() => categoryIndex(owner, categories), [owner, categories]);
  const dateFormat = useMemo(() => entryDateFormatter(locale), [locale]);
  const source = useMemo(() => {
    const typed = flow === 'all' ? (rows ?? []) : selectEntriesByType(rows ?? [], flow);
    const labels = new Set<string>();
    const codes = new Set<string>();
    try {
      for (const entry of typed) {
        labels.add(ensureCategory(entry.category));
        codes.add(currencyOf(entry));
      }
    } catch {
      return null;
    }
    return {
      typed,
      labels: [...labels].sort((a, b) => a.localeCompare(b, locale)),
      currencies: ['all', ...[...codes].sort()],
    };
  }, [rows, flow, locale]);
  const filtered = useMemo(() => {
    const range = applyTimeframeFilter(source?.typed ?? [], timeframe, today);
    if (currency === 'all' && !category && !query) return range;
    return range.filter((entry) => {
      if (currency !== 'all' && currencyOf(entry) !== currency) return false;
      const name = ensureCategory(entry.category);
      if (category && name !== category) return false;
      if (!query) return true;
      const linked = entry.category_id && categoryById.get(entry.category_id);
      return (
        name.toLowerCase().includes(query) ||
        (linked && linked.name.toLowerCase().includes(query)) ||
        currencyOf(entry).toLowerCase().includes(query) ||
        entry.note?.toLowerCase().includes(query)
      );
    });
  }, [source, timeframe, today, currency, category, query, categoryById]);
  const summaries = useMemo(() => {
    try {
      return summarizeByCurrency(filtered);
    } catch {
      // Keep malformed historical entries visible for correction. Never show partial totals.
      return null;
    }
  }, [filtered]);
  const sorted = useMemo(
    () => sortEntriesByMode(filtered, summaries ? sort : 'recent'),
    [filtered, sort, summaries]
  );

  const edit = useCallback(
    (item: LocalEntry) => {
      navigation.navigate('AddEntry', { local_id: item.local_id });
    },
    [navigation]
  );
  const remove = useCallback(
    (id: string) => {
      Alert.alert(
        'Delete transaction?',
        'This entry will be removed from your other devices after sync.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteEntry(id);
                showToast('Transaction deleted');
              } catch {
                showToast('Could not delete the transaction.', 'error');
              }
            },
          },
        ]
      );
    },
    [deleteEntry, showToast]
  );
  const renderRow = useCallback(
    ({ item }: { item: LocalEntry }) => (
      <TransactionCard
        item={item}
        category={item.category_id ? categoryById.get(item.category_id) : undefined}
        locale={locale}
        dateFormat={dateFormat}
        onEdit={edit}
        onDelete={remove}
      />
    ),
    [categoryById, locale, dateFormat, edit, remove]
  );
  const reset = () => {
    setTimeframe('all');
    setSearch('');
    setCurrency('all');
    setCategory(undefined);
  };

  if (isLoading)
    return <ActivityIndicator accessibilityLabel="Loading transactions" color={colors.primary} />;
  if (error || !rows || !source)
    return (
      <Retry
        message="Unable to read the transactions for this account."
        onPress={() => void refetch()}
      />
    );
  const mixed = !!summaries && summaries.length > 1;
  const filteredView = timeframe !== 'all' || !!category || currency !== 'all' || !!search;
  const header = (
    <View style={styles.header}>
      <View style={styles.search}>
        <MaterialIcon name="search" size={21} color={colors.muted} />
        <TextInput
          accessibilityLabel="Search by note, category or currency"
          placeholder="Note, category or currency"
          placeholderTextColor={colors.muted}
          value={search}
          maxLength={160}
          onChangeText={setSearch}
          style={styles.input}
          returnKeyType="search"
          autoCorrect={false}
        />
        {!!search && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            style={styles.iconButton}
            onPress={() => setSearch('')}
          >
            <MaterialIcon name="close" color={colors.subtleText} size={20} />
          </TouchableOpacity>
        )}
      </View>
      <ReportChoices
        label="Time period"
        options={['all', '7d', 'month', '30d'] as const}
        selected={timeframe}
        onSelect={setTimeframe}
        format={(period) => periods[period]}
      />
      {(source.currencies.length > 2 || currency !== 'all') && (
        <ReportChoices
          label="Currency"
          options={source.currencies}
          selected={currency}
          onSelect={setCurrency}
          format={(code) => (code === 'all' ? 'All currencies' : code)}
        />
      )}
      <View style={styles.filterRow}>
        <TouchableOpacity
          style={styles.category}
          accessibilityRole="button"
          accessibilityLabel={'Filter by category, ' + (category ?? 'all')}
          onPress={() => {
            Keyboard.dismiss();
            setPickerOpen(true);
          }}
        >
          <MaterialIcon name="category" size={18} color={colors.primary} />
          <Text numberOfLines={2} style={styles.categoryText}>
            {category ?? 'All categories'}
          </Text>
          <MaterialIcon name="expand-more" size={20} color={colors.muted} />
        </TouchableOpacity>
        {category && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Clear category filter"
            style={styles.iconButton}
            onPress={() => setCategory(undefined)}
          >
            <MaterialIcon name="close" color={colors.subtleText} size={20} />
          </TouchableOpacity>
        )}
        {filteredView && (
          <TouchableOpacity accessibilityRole="button" onPress={reset} style={styles.reset}>
            <Text style={styles.link}>Reset</Text>
          </TouchableOpacity>
        )}
      </View>

      {!summaries ? (
        <Text style={styles.error} accessibilityRole="alert">
          Totals unavailable. A transaction has an unsupported currency or amount.
        </Text>
      ) : mixed ? (
        <ScrollView
          horizontal
          contentContainerStyle={styles.cards}
          keyboardShouldPersistTaps="handled"
        >
          {summaries.map((summary) => (
            <SummaryCard
              key={summary.currency}
              summary={summary}
              width={cardWidth}
              flow={flow}
              locale={locale}
            />
          ))}
        </ScrollView>
      ) : summaries.length === 1 ? (
        <SummaryCard summary={summaries[0]} flow={flow} locale={locale} />
      ) : null}

      {!!sorted.length && (
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Transactions ({sorted.length.toLocaleString(locale)})
          </Text>
          {!!summaries && (
            <TouchableOpacity
              style={styles.sort}
              accessibilityRole="button"
              accessibilityLabel={
                sort === 'recent'
                  ? 'Sort by highest amount within each currency'
                  : 'Sort by newest transaction'
              }
              onPress={() => setSort(sort === 'recent' ? 'amount' : 'recent')}
            >
              <MaterialIcon name="sort" size={19} color={colors.primary} />
              <Text style={styles.link}>
                {sort === 'recent' ? 'Newest' : mixed ? 'Highest by currency' : 'Highest'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );

  return (
    <>
      <FlatList
        data={sorted}
        renderItem={renderRow}
        keyExtractor={(item) => item.local_id}
        ListHeaderComponent={header}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 80 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        ListEmptyComponent={
          <View style={styles.center}>
            <MaterialIcon name="receipt-long" size={40} color={colors.muted} />
            <Text style={styles.empty}>
              {filteredView ? 'No matching transactions' : 'No transactions yet'}
            </Text>
            {filteredView && (
              <TouchableOpacity accessibilityRole="button" onPress={reset} style={styles.reset}>
                <Text style={styles.link}>Clear filters</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.button}
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('AddEntry', {
                  type: flow === 'all' ? undefined : flow,
                  currency: currency === 'all' ? undefined : currency,
                })
              }
            >
              <Text style={styles.buttonText}>
                {flow === 'all' ? 'Add transaction' : flow === 'in' ? 'Add income' : 'Add expense'}
              </Text>
            </TouchableOpacity>
          </View>
        }
      />
      {pickerOpen && (
        <CategoryPickerModal
          visible
          categories={source.labels}
          selected={category}
          title="Filter by category"
          onClose={() => setPickerOpen(false)}
          onSelect={(name: string) => {
            setCategory(name);
            setPickerOpen(false);
          }}
        />
      )}
    </>
  );
}

export default function HistoryScreen() {
  return <TransactionListScreen flow="all" />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16 },
  header: { gap: 6, paddingTop: 4, marginBottom: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    minHeight: 48,
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 10, fontSize: 15, color: colors.text },
  filterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  category: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderColor: colors.border,
    borderWidth: 1,
    backgroundColor: colors.card,
  },
  categoryText: { flex: 1, fontWeight: '600', color: colors.strongMuted, fontSize: 14 },
  iconButton: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  reset: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  link: { fontSize: 14, color: colors.primary, fontWeight: '700', flexShrink: 1 },
  cards: { gap: 12, paddingBottom: 6 },
  summary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    gap: 8,
  },
  summaryHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  summaryLabel: { color: colors.subtleText, fontSize: 14, fontWeight: '600' },
  count: {
    fontWeight: '600',
    color: colors.strongMuted,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 10,
    paddingVertical: 4,
    paddingHorizontal: 10,
    fontSize: 12,
  },
  total: { fontWeight: '800', fontSize: 25, fontVariant: ['tabular-nums'] },
  figures: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingTop: 12,
    marginTop: 4,
  },
  metric: { flexGrow: 1, flexShrink: 1, flexBasis: 120, gap: 4 },
  metricLabel: { fontSize: 12, color: colors.subtleText },
  metricValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  sectionTitle: { fontWeight: '700', fontSize: 16, color: colors.text, flexShrink: 1 },
  sort: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  center: { padding: 24, gap: 12, alignItems: 'center' },
  empty: { fontSize: 16, fontWeight: '600', color: colors.subtleText, textAlign: 'center' },
  error: { fontSize: 14, color: '#B42318', textAlign: 'center', paddingVertical: 12 },
  button: {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 10,
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  buttonText: { fontSize: 15, fontWeight: '700', color: colors.white, textAlign: 'center' },
});
