import React, { memo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import type { CategoryRow } from '../db/categories';
import type { LocalEntry } from '../db/entries';
import { ensureCategory, getIconForCategory } from '../constants/categories';
import { entryTimestamp } from '../utils/entryFilters';
import { formatEntry } from '../utils/financePreferences';
import { isIncome } from '../utils/transactionType';
import { colors } from '../utils/design';
import SwipeableTransactionRow from './SwipeableTransactionRow';

type Props = {
  item: LocalEntry;
  category?: CategoryRow;
  locale: string;
  dateFormat: Intl.DateTimeFormat;
  onEdit: (item: LocalEntry) => void;
  onDelete?: (id: string) => void;
  hideAmount?: boolean;
};

type IconName = keyof typeof MaterialIcon.glyphMap;

export default memo(function TransactionCard({
  item,
  category,
  locale,
  dateFormat,
  onEdit,
  onDelete,
  hideAmount,
}: Props) {
  const income = isIncome(item.type);
  const label = ensureCategory(item.category);
  // Display the original snapshot. Never match a renamed or archived category by name.
  const linked =
    category?.id === item.category_id &&
    category?.user_id === item.user_id &&
    category?.type === (income ? 'income' : 'expense')
      ? category
      : undefined;
  const icon =
    linked?.icon && Object.prototype.hasOwnProperty.call(MaterialIcon.glyphMap, linked.icon)
      ? linked.icon
      : getIconForCategory(label);
  const accent = income ? '#107048' : '#B42318';
  const timestamp = entryTimestamp(item);
  const date = Number.isFinite(timestamp) ? dateFormat.format(timestamp) : 'Date unavailable';
  const pending = item.need_sync === 1 || item.sync_status === 0;
  const amount = hideAmount ? '••••' : formatEntry(item, locale);
  const edit = () => onEdit(item);
  const remove = () => onDelete?.(item.local_id);
  const row = (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.body}
        activeOpacity={0.72}
        accessibilityRole="button"
        accessibilityLabel={[
          'Edit ' + (income ? 'income' : 'expense'),
          label,
          amount,
          item.note,
          date,
          pending ? 'Pending sync' : null,
        ]
          .filter(Boolean)
          .join(', ')}
        onPress={edit}
      >
        <View
          style={[
            styles.icon,
            {
              backgroundColor: linked?.color
                ? linked.color + '24'
                : income
                  ? colors.accentGreenSoft
                  : colors.accentRedSoft,
            },
          ]}
        >
          <MaterialIcon name={icon as IconName} size={21} color={linked?.color || accent} />
        </View>
        <View style={styles.details}>
          <View style={styles.heading}>
            <Text style={styles.title} numberOfLines={2}>
              {label}
            </Text>
            <Text style={[styles.amount, { color: accent }]}>
              {income ? '+' : '−'}
              {amount}
            </Text>
          </View>
          {item.note ? (
            <Text style={styles.note} numberOfLines={2}>
              {item.note}
            </Text>
          ) : null}
          <View style={styles.meta}>
            <Text style={styles.date}>{date}</Text>
            {pending ? (
              <View style={styles.pending}>
                <MaterialIcon name="access-time" size={14} color="#92400E" />
                <Text style={styles.pendingText}>Pending sync</Text>
              </View>
            ) : item.sync_status === 1 ? (
              <MaterialIcon name="check-circle" size={14} color="#107048" />
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
      {onDelete && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={'Delete ' + label + ' transaction'}
          style={styles.delete}
          onPress={remove}
        >
          <MaterialIcon name="delete-outline" size={21} color={colors.subtleText} />
        </TouchableOpacity>
      )}
    </View>
  );

  return onDelete ? (
    <SwipeableTransactionRow styles={styles} onEdit={edit} onDelete={remove}>
      {row}
    </SwipeableTransactionRow>
  ) : (
    <View style={styles.swipeContainer}>{row}</View>
  );
});

const styles = StyleSheet.create({
  swipeContainer: { marginBottom: 10, borderRadius: 16, overflow: 'hidden' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
  },
  body: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14 },
  icon: { height: 38, width: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  details: { flex: 1, gap: 4 },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    columnGap: 8,
    rowGap: 3,
  },
  title: { fontSize: 15, fontWeight: '700', color: colors.text, maxWidth: '100%' },
  amount: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'], maxWidth: '100%' },
  note: { fontSize: 13, color: colors.subtleText },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  date: { color: colors.muted, fontSize: 12, flexShrink: 1 },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pendingText: { fontSize: 12, color: '#92400E' },
  delete: { width: 44, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  leftAction: {
    width: 80,
    backgroundColor: '#B42318',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    marginRight: 8,
  },
  rightAction: {
    width: 80,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    marginLeft: 8,
  },
  actionText: { color: colors.white, fontSize: 12, fontWeight: '600', marginTop: 4 },
});
