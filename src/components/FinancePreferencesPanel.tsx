import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { useFinancePreferences } from '../hooks/useFinancePreferences';
import {
  COUNTRIES,
  countryFlag,
  currencySymbol,
  suggestCurrency,
  supportsLedgerCurrency,
  SUPPORTED_CURRENCIES,
} from '../utils/financePreferences';
import { colors } from '../utils/design';
import { CategoryCatalog } from './CategoryPickerModal';
import CurrencyPickerModal, { CountryPickerModal } from './CurrencyPickerModal';

type Finance = ReturnType<typeof useFinancePreferences>;
type Setting = 'country' | 'currency' | 'reportingCurrency';

export default function FinancePreferencesPanel() {
  const finance = useFinancePreferences();
  return (
    <View style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">
        Transaction preferences
      </Text>
      {finance.settingsError ? (
        <>
          <Text style={styles.note} accessibilityRole="alert">
            Could not open your preferences on this device.
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.action}
            onPress={() => void finance.retry()}
          >
            <Text style={styles.link}>Try again</Text>
          </Pressable>
        </>
      ) : finance.settingsReady ? (
        <Settings key={finance.ownerId} {...finance} />
      ) : (
        <ActivityIndicator color={colors.primary} accessibilityLabel="Loading preferences" />
      )}
    </View>
  );
}

function Settings({
  preferences,
  categories,
  save,
  editCategory,
  catalogReady,
  catalogError,
  retryCatalog,
}: Finance) {
  const [panel, setPanel] = useState<Setting | 'categories' | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const { country, locale, currency, reportingCurrency } = preferences;
  const region = COUNTRIES.find((item) => item.code === country);
  const suggested = suggestCurrency(country);
  const active = categories.filter((row) => !row.archived_at).length;

  const currencyLabel = (code: string) => {
    const symbol = currencySymbol(code, locale);
    const name = SUPPORTED_CURRENCIES.find((item) => item.code === code)?.name;
    return [code, code !== symbol && symbol, name].filter(Boolean).join(' · ');
  };

  const close = () => {
    if (!lock.current) setPanel(null);
  };

  async function choose(field: Setting, value: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (value !== preferences[field]) {
        await save({ [field]: value });
        setNotice('Saved on this device');
      }
      setPanel(null);
    } catch {
      Alert.alert('Unable to save', 'Your previous preferences have been retained.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Text style={styles.note}>
        Applies to this device only. Changing these settings won’t convert or update existing
        transactions.
      </Text>
      <SettingRow
        label="Country or region"
        detail={countryFlag(country) + '  ' + (region?.name ?? country)}
        icon="public"
        busy={busy}
        onPress={() => setPanel('country')}
      />
      <SettingRow
        label="New transaction currency"
        detail={currencyLabel(currency)}
        icon="payments"
        busy={busy}
        onPress={() => setPanel('currency')}
      />
      {suggested && supportsLedgerCurrency(suggested) && suggested !== currency && (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void choose('currency', suggested)}
          style={[styles.action, styles.suggestion]}
        >
          <Text style={styles.link}>Use {suggested} for new transactions</Text>
          <Text style={styles.note}>Suggested for {region?.name}</Text>
        </Pressable>
      )}
      <SettingRow
        label="Default reporting currency"
        detail={currencyLabel(reportingCurrency)}
        icon="assessment"
        busy={busy}
        onPress={() => setPanel('reportingCurrency')}
      />
      <Text style={styles.note}>
        Reports show one currency at a time, without exchange-rate conversion.
      </Text>
      <SettingRow
        label="Manage categories"
        detail={
          catalogError
            ? 'Couldn’t load categories · Tap to retry'
            : catalogReady
              ? active + ' active · ' + (categories.length - active) + ' archived'
              : 'Loading categories…'
        }
        icon="category"
        busy={busy || (!catalogReady && !catalogError)}
        onPress={() => {
          if (catalogError) void retryCatalog();
          else setPanel('categories');
        }}
      />
      {busy && <ActivityIndicator accessibilityLabel="Saving preferences" color={colors.primary} />}
      {!!notice && !busy && (
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {notice}
        </Text>
      )}
      <CountryPickerModal
        visible={panel === 'country'}
        country={country}
        onClose={close}
        onSelect={(code) => void choose('country', code)}
        busy={busy}
      />
      {(panel === 'currency' || panel === 'reportingCurrency') && (
        <CurrencyPickerModal
          visible
          title={panel === 'currency' ? 'New transaction currency' : 'Reporting currency'}
          currency={preferences[panel]}
          locale={locale}
          onClose={close}
          onSelect={(code) => void choose(panel, code)}
          busy={busy}
        />
      )}
      <CategoryCatalog
        visible={panel === 'categories' && catalogReady}
        categories={categories}
        editCategory={editCategory}
        onClose={close}
      />
    </>
  );
}

function SettingRow({
  label,
  icon,
  detail,
  busy,
  onPress,
}: {
  label: string;
  detail: string;
  icon: keyof typeof MaterialIcon.glyphMap;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label + ', ' + detail}
      accessibilityState={{ disabled: busy }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      disabled={busy}
      onPress={onPress}
    >
      <View style={styles.icon}>
        <MaterialIcon name={icon} size={22} color={colors.primary} />
      </View>
      <View style={styles.fill}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.note}>{detail}</Text>
      </View>
      <MaterialIcon name="chevron-right" size={22} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 20,
    gap: 8,
  },
  heading: { fontSize: 18, fontWeight: '700', color: colors.text },
  label: { fontSize: 16, fontWeight: '600', color: colors.text },
  note: { fontSize: 14, color: colors.subtleText, lineHeight: 20 },
  fill: { flex: 1, gap: 3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingVertical: 10,
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  icon: {
    backgroundColor: colors.softCard,
    borderRadius: 12,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: { minHeight: 48, justifyContent: 'center' },
  suggestion: { backgroundColor: colors.softCard, padding: 12, borderRadius: 12, gap: 3 },
  link: { color: colors.primary, fontWeight: '700' },
  status: { color: colors.strongMuted, fontSize: 13, paddingVertical: 4 },
  pressed: { backgroundColor: colors.softCard },
});
