import React from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  COUNTRIES,
  countryFlag,
  currencySymbol,
  SUPPORTED_CURRENCIES,
} from '../utils/financePreferences';
import { colors } from '../utils/design';
import { FinanceSheet, SearchList } from './FinanceSheet';

type Props = {
  visible: boolean;
  title?: string;
  busy?: boolean;
  onClose: () => void;
  onSelect: (code: string) => void;
};

export default function CurrencyPickerModal({
  visible,
  currency,
  locale,
  onClose,
  onSelect,
  busy,
  title = 'Transaction currency',
}: Props & { currency: string; locale: string }) {
  if (!visible) return null;
  return (
    <FinanceSheet title={title} onClose={onClose} busy={busy}>
      <SearchList
        placeholder="Search by currency, code or symbol"
        data={SUPPORTED_CURRENCIES}
        id={(item) => item.code}
        label={(item) => item.code}
        detail={(item) => item.name}
        terms={(item) => [item.code, item.name, currencySymbol(item.code, locale)].join(' ')}
        accessory={(item) => <Text style={styles.symbol}>{currencySymbol(item.code, locale)}</Text>}
        empty="No currencies available."
        onSelect={(item) => onSelect(item.code)}
        selected={currency}
        busy={busy}
      />
    </FinanceSheet>
  );
}

export function CountryPickerModal({
  visible,
  country,
  onClose,
  onSelect,
  busy,
}: Props & { country: string }) {
  if (!visible) return null;
  return (
    <FinanceSheet title="Country or region" onClose={onClose} busy={busy}>
      <SearchList
        placeholder="Search country or region"
        data={COUNTRIES}
        id={(item) => item.code}
        label={(item) => item.name}
        detail={(item) => [item.code, item.currency].filter(Boolean).join(' · ')}
        terms={(item) => [item.code, item.name, item.currency].join(' ')}
        accessory={(item) => <Text style={styles.flag}>{countryFlag(item.code)}</Text>}
        empty="No regions available."
        onSelect={(item) => onSelect(item.code)}
        selected={country}
        busy={busy}
      />
    </FinanceSheet>
  );
}

const styles = StyleSheet.create({
  symbol: {
    width: 52,
    textAlign: 'center',
    color: colors.primary,
    fontSize: 17,
    fontWeight: '700',
  },
  flag: { fontSize: 24 },
});
