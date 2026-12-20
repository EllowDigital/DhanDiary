import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import FullScreenSpinner from '../components/FullScreenSpinner';
import {
  ReportChoices,
  ReportFrame,
  type ReportProps,
  useReportConversion,
  useReportPeriod,
} from '../components/ReportControls';
import { colors } from '../utils/design';
import { getSession } from '../db/session';
import { entriesForCurrency } from '../utils/financePreferences';
import { exportToFile, shareFile, discardReport } from '../utils/reportExporter';
import { RateUnavailable } from '../utils/exchangeRates';
import { waitForIdle } from '../utils/background';

const formats = ['pdf', 'excel', 'csv', 'json'] as const;
type Format = (typeof formats)[number];
const ALL = 'All currencies';

function CheckOption({
  label,
  checked,
  toggle,
}: {
  label: string;
  checked: boolean;
  toggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={styles.option}
      onPress={toggle}
    >
      <MaterialIcon
        name={checked ? 'check-box' : 'check-box-outline-blank'}
        color={colors.primary}
        size={24}
      />
      <Text style={styles.optionText}>{label}</Text>
    </Pressable>
  );
}

function ExportReport({ ledger, owner, preferences }: ReportProps) {
  const { locale, reportingCurrency } = preferences;
  const period = useReportPeriod(ledger, locale, 'Month');
  const [currency, setCurrency] = useState(ALL);
  const [format, setFormat] = useState<Format>('pdf');
  const [notes, setNotes] = useState(true);
  const [grouped, setGrouped] = useState(true);
  const [exporting, setExporting] = useState(false);
  const running = useRef(false);
  const active = useRef<AbortController | null>(null);
  // Also cancel a deferred confirmation, pending print job or share action
  // when this screen loses focus or the active account is replaced.
  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      active.current = controller;
      setExporting(running.current);
      return () => {
        controller.abort();
        active.current = null;
      };
    }, [])
  );

  // Keep an explicit single-currency choice even if a later period is empty.
  // Falling back to "All" here would disclose unintended records.
  const entries = useMemo(
    () => (currency === ALL ? period.entries : entriesForCurrency(period.entries, currency)),
    [period.entries, currency]
  );
  const sources = useMemo(
    () => (currency === ALL ? period.currencies : entries.length ? [currency] : []),
    [currency, period.currencies, entries.length]
  );
  const fx = useReportConversion(sources, reportingCurrency, locale);
  const count = entries.length;
  const canExport = count > 0 && !fx.pending && !exporting;
  const quantity = count.toLocaleString(locale) + (count === 1 ? ' transaction' : ' transactions');

  function requestExport() {
    const signal = active.current?.signal;
    if (!canExport || !signal || signal.aborted || running.current) return;
    const execute = async () => {
      if (running.current || signal.aborted) return;
      running.current = true;
      setExporting(true);
      let file: string | undefined;
      try {
        await waitForIdle();
        if (signal.aborted) return;
        file = await exportToFile(format, entries, {
          title: 'DhanDiary statement',
          periodLabel: period.label,
          groupBy: grouped ? 'category' : 'none',
          includeNotes: notes,
          conversion: fx.conversion,
          locale,
        });
        if ((await getSession())?.id !== owner || signal.aborted) return;
        if (await shareFile(file, signal)) file = undefined;
      } catch (error) {
        if (!signal.aborted) {
          Alert.alert(
            'Export failed',
            error instanceof RateUnavailable
              ? error.message
              : 'Unable to create or share the report. Try a shorter period or another format.'
          );
        }
      } finally {
        if (file) await discardReport(file);
        running.current = false;
        if (active.current) setExporting(false);
      }
    };
    if (format === 'pdf' && count > 800) {
      Alert.alert('Large report', 'Generating a PDF with ' + quantity + ' may take a while.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: () => void execute() },
      ]);
    } else {
      void execute();
    }
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>
            Transactions
          </Text>
          {period.controls}
          <ReportChoices
            label="Original currency"
            options={[ALL, ...ledger.currencies]}
            selected={currency}
            onSelect={setCurrency}
          />
          {fx.controls}
          <View style={styles.preview}>
            <MaterialIcon
              name={count ? 'receipt-long' : 'info-outline'}
              size={22}
              color={colors.primary}
            />
            <View style={styles.grow}>
              <Text accessibilityLiveRegion="polite" style={styles.count}>
                {count ? quantity : 'No matching transactions'}
              </Text>
              <Text style={styles.note}>
                {!count
                  ? 'Choose another period or clear a filter.'
                  : 'Original totals by currency · ' + sources.join(', ')}
              </Text>
              {fx.conversion && (
                <Text style={styles.note}>
                  Includes estimates in {reportingCurrency} and reference rates.
                </Text>
              )}
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>
            File format
          </Text>
          <ReportChoices<Format>
            wrap
            label="File type"
            options={formats}
            selected={format}
            onSelect={setFormat}
            format={(choice) => (choice === 'excel' ? 'Excel' : choice.toUpperCase())}
          />
          <CheckOption
            label="Include transaction notes"
            checked={notes}
            toggle={() => setNotes(!notes)}
          />
          <CheckOption
            label="Include category summaries"
            checked={grouped}
            toggle={() => setGrouped(!grouped)}
          />
          {format === 'csv' && (
            <Text style={styles.note}>
              The CSV includes summary tables after the transaction rows.
            </Text>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={!canExport}
          accessibilityState={{ disabled: !canExport, busy: exporting }}
          onPress={requestExport}
          style={[styles.button, !canExport && styles.disabled]}
        >
          <MaterialIcon name="ios-share" color={colors.white} size={21} />
          <Text style={styles.buttonText}>Export &amp; share</Text>
        </Pressable>
        <Text style={[styles.note, styles.privacy]}>
          The file contains financial details. Share it only with people and apps you trust.
        </Text>
      </ScrollView>
      <FullScreenSpinner visible={exporting} message="Preparing report…" />
    </>
  );
}

export default function ExportScreen() {
  return <ReportFrame title="Export data" screen={ExportReport} />;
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
    gap: 6,
  },
  heading: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 4 },
  grow: { flex: 1 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10 },
  optionText: { color: colors.strongMuted, fontSize: 15, fontWeight: '600', flex: 1 },
  note: { color: colors.subtleText, fontSize: 14, lineHeight: 20 },
  privacy: { textAlign: 'center', paddingHorizontal: 12 },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    marginTop: 6,
    backgroundColor: colors.softCard,
  },
  count: { fontSize: 16, color: colors.text, fontWeight: '700', marginBottom: 4 },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 54,
    padding: 12,
  },
  disabled: { backgroundColor: colors.muted },
  buttonText: { fontSize: 16, fontWeight: '700', color: colors.white, flexShrink: 1 },
});
