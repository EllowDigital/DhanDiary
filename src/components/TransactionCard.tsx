import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Dimensions,
  Text as RNText,
  ViewStyle,
} from 'react-native';
import { Text } from '@rneui/themed';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { RectButton } from 'react-native-gesture-handler';
import dayjs from 'dayjs';
import { formatDate } from '../utils/date';
import AppCard from './AppCard';
import { isIncome } from '../utils/transactionType';
import { ensureCategory } from '../constants/categories';
import { currencyOf, formatLedgerAmount } from '../utils/financePreferences';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const scale = SCREEN_WIDTH / 390;
const font = (s: number) => Math.round(s * scale);

type Props = {
  item: any;
  onEdit?: (item: any) => void;
  onDelete?: (local_id: string) => void;
  enableSwipe?: boolean;
  compact?: boolean;
};

const TransactionCardInner: React.FC<Props> = ({
  item,
  onEdit,
  onDelete,
  enableSwipe = true,
  compact = false,
}) => {
  const anim = useRef(new Animated.Value(0.9)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: 1,
      useNativeDriver: true,
      friction: 6,
    }).start();
  }, []);

  const hasSwipeActions = Boolean(onEdit || onDelete);
  const shouldSwipe = enableSwipe && hasSwipeActions;

  const renderLeftActions = () =>
    onEdit ? (
      <RectButton
        style={[styles.swipeAction, { backgroundColor: '#1E88E5' }]}
        onPress={() => onEdit?.(item)}
      >
        <MaterialIcon name="edit" size={24} color="#fff" />
        <RNText style={styles.swipeText}>Edit</RNText>
      </RectButton>
    ) : null;

  const renderRightActions = () =>
    onDelete ? (
      <RectButton
        style={[styles.swipeAction, { backgroundColor: '#D32F2F' }]}
        onPress={() => onDelete?.(item.local_id)}
      >
        <MaterialIcon name="delete" size={24} color="#fff" />
        <RNText style={styles.swipeText}>Delete</RNText>
      </RectButton>
    ) : null;

  const cardStyles: ViewStyle[] = [styles.card];
  if (compact) cardStyles.push(styles.cardCompact);

  const cardContent = (
    <Animated.View style={{ transform: [{ scale: anim }] }}>
      <AppCard style={cardStyles}>
        <View style={styles.row}>
          {/* ICON */}
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: isIncome(item.type) ? '#E8F5E9' : '#FDECEA' },
            ]}
          >
            <MaterialIcon
              name={isIncome(item.type) ? 'arrow-downward' : 'arrow-upward'}
              size={26}
              color={isIncome(item.type) ? '#2E7D32' : '#C62828'}
            />
          </View>

          {/* MAIN CONTENT */}
          <View style={styles.middleContent}>
            <Text style={styles.categoryText}>{ensureCategory(item.category)}</Text>
            <Text style={styles.noteText}>{item.note || 'No description'}</Text>
          </View>

          {/* RIGHT SIDE */}
          <View style={styles.rightSide}>
            <Text
              style={[styles.amountText, { color: isIncome(item.type) ? '#2E7D32' : '#C62828' }]}
            >
              {isIncome(item.type) ? '+' : '-'}
              {formatLedgerAmount(Number(item.amount), currencyOf(item))}
            </Text>

            <RNText style={styles.dateText}>
              {formatDate(item.date || item.created_at, 'DD MMM YYYY')}
            </RNText>

            {/* Sync badge */}
            {item && item.sync_status !== undefined && (
              <View style={{ marginTop: 6, alignItems: 'center' }}>
                {item.sync_status === 1 ? (
                  <MaterialIcon name="check-circle" size={14} color="#10B981" />
                ) : item.sync_status === 0 ? (
                  <MaterialIcon name="access-time" size={14} color="#F59E0B" />
                ) : item.sync_status === 2 ? (
                  <MaterialIcon name="delete" size={14} color="#EF4444" />
                ) : null}
              </View>
            )}

            {/* ACTION ICONS: Only show if handlers are provided */}
            {(onEdit || onDelete) && (
              <View style={styles.actionsRow}>
                {onEdit && (
                  <TouchableOpacity onPress={() => onEdit(item)} style={styles.iconButton}>
                    <MaterialIcon name="edit" size={18} color="#444" />
                  </TouchableOpacity>
                )}
                {onDelete && (
                  <TouchableOpacity
                    onPress={() => onDelete(item.local_id)}
                    style={[styles.iconButton, { marginLeft: 12 }]}
                  >
                    <MaterialIcon name="delete" size={18} color="#D32F2F" />
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        </View>
      </AppCard>
    </Animated.View>
  );

  if (!shouldSwipe) return cardContent;

  return (
    <Swipeable
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={renderLeftActions}
      renderRightActions={renderRightActions}
      enabled={shouldSwipe}
    >
      {cardContent}
    </Swipeable>
  );
};

const TransactionCard = React.memo(TransactionCardInner, (prev, next) => {
  // shallow compare item id and a few stable props to avoid unnecessary re-renders
  try {
    if (prev.item && next.item) {
      if (prev.item.local_id !== next.item.local_id) return false;
      if (prev.item.amount !== next.item.amount) return false;
      if (prev.item.updated_at !== next.item.updated_at) return false;
      if (prev.item.type !== next.item.type) return false;
      if (prev.item.currency !== next.item.currency) return false;
      if (prev.item.category !== next.item.category || prev.item.note !== next.item.note)
        return false;
    }
  } catch (e) {}
  // assume handlers stable (caller should memoize) — otherwise re-render
  return (
    prev.onEdit === next.onEdit &&
    prev.onDelete === next.onDelete &&
    prev.enableSwipe === next.enableSwipe &&
    prev.compact === next.compact
  );
});

export default TransactionCard;

/* ------------------------------------
               STYLES
-------------------------------------*/
const styles = StyleSheet.create({
  card: {
    marginHorizontal: 12,
    marginVertical: 8,
    paddingVertical: 12,
    borderRadius: 16,

    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  cardCompact: {
    marginHorizontal: 0,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },

  middleContent: {
    flex: 1,
  },

  categoryText: {
    fontSize: font(15),
    fontWeight: '700',
    color: '#1E293B',
  },

  noteText: {
    marginTop: 4,
    fontSize: font(13),
    color: '#6B7280',
  },

  rightSide: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },

  amountText: {
    fontWeight: '700',
    fontSize: font(15),
  },

  dateText: {
    fontSize: font(12),
    color: '#94A3B8',
    marginTop: 6,
  },

  actionsRow: {
    flexDirection: 'row',
    marginTop: 10,
  },

  iconButton: {
    padding: 6,
    borderRadius: 6,
    backgroundColor: '#F3F4F6',
  },

  swipeAction: {
    width: 80,
    justifyContent: 'center',
    alignItems: 'center',
  },

  swipeText: {
    color: '#fff',
    marginTop: 4,
    fontSize: 12,
  },
});
