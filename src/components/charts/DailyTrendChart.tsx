import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { colors } from '../../utils/design';
import { formatLedgerAmount } from '../../utils/financePreferences';

interface Props {
  data: readonly { date: string; label: string; amount: string; value: number }[];
  currency: string;
  locale: string;
}

// The plot uses relative coordinates. The readout always comes from the
// original minor-unit total, including currencies with 0, 3 or 4 decimals.
export default function DailyTrendChart({ data, currency, locale }: Props) {
  const [selected, setSelected] = useState<string>();
  const [width, setWidth] = useState(0);
  const { points, peak } = useMemo(() => {
    let peak = 0;
    data.forEach((point, i) => {
      if (point.value > data[peak].value) peak = i;
    });
    const max = data[peak]?.value || 1;
    const points = data.map((point, index) => ({
      x: data.length === 1 ? width / 2 : 8 + (index * Math.max(0, width - 16)) / (data.length - 1),
      y: 142 - (132 * point.value) / max,
    }));
    return { peak, points };
  }, [data, width]);

  if (!data.length) return <Text style={styles.label}>No expenses for this period.</Text>;
  const chosen = data.findIndex((p) => p.date === selected);
  const index = chosen < 0 ? peak : chosen;
  const item = data[index];
  const value = formatLedgerAmount(item.amount, currency, locale);
  const move = (direction: -1 | 1) => {
    const candidate = data[index + direction];
    if (candidate) setSelected(candidate.date);
  };
  const arrow = (direction: -1 | 1) => {
    const disabled = !data[index + direction];
    return (
      <Pressable
        style={styles.arrow}
        accessibilityRole="button"
        accessibilityLabel={direction === -1 ? 'Previous data point' : 'Next data point'}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => move(direction)}
      >
        <MaterialIcon
          name={direction === -1 ? 'chevron-left' : 'chevron-right'}
          size={24}
          color={disabled ? colors.border : colors.primary}
        />
      </Pressable>
    );
  };

  return (
    <View>
      <View style={styles.row}>
        {data.length > 1 && arrow(-1)}
        <View style={styles.details} accessible accessibilityLiveRegion="polite">
          <Text style={styles.label}>
            {index === peak ? 'Peak · ' : ''}
            {item.label}
          </Text>
          <Text style={styles.amount}>{value}</Text>
        </View>
        {data.length > 1 && arrow(1)}
      </View>
      {data.length > 1 && (
        <View>
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel="Spending by period"
            accessibilityHint="Adjust to hear each total"
            accessibilityValue={{
              min: 1,
              max: data.length,
              now: index + 1,
              text: item.label + ', ' + value,
            }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={({ nativeEvent }) =>
              move(nativeEvent.actionName === 'increment' ? 1 : -1)
            }
            onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
            onPress={({ nativeEvent }) => {
              const x = (nativeEvent.locationX - 8) / Math.max(width - 16, 1);
              const next = Math.round(Math.min(1, Math.max(0, x)) * (data.length - 1));
              setSelected(data[next].date);
            }}
            style={styles.plot}
          >
            {width > 16 && (
              <View pointerEvents="none">
                <Svg width={width} height={152}>
                  {[10, 76, 142].map((y) => (
                    <Line
                      key={y}
                      x1={8}
                      x2={width - 8}
                      y1={y}
                      y2={y}
                      stroke={colors.border}
                      strokeDasharray="4 4"
                    />
                  ))}
                  <Polyline
                    points={points.map((p) => p.x + ',' + p.y).join(' ')}
                    fill="none"
                    stroke={colors.primary}
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                  />
                  <Line
                    x1={points[index].x}
                    x2={points[index].x}
                    y1={points[index].y}
                    y2={142}
                    stroke={colors.secondary}
                    strokeDasharray="3 3"
                  />
                  <Circle
                    cx={points[index].x}
                    cy={points[index].y}
                    r={5}
                    fill={colors.card}
                    stroke={colors.primary}
                    strokeWidth={3}
                  />
                </Svg>
              </View>
            )}
          </Pressable>
          <View style={styles.row}>
            <Text style={styles.label}>{data[0].label}</Text>
            <Text style={styles.label}>{data[data.length - 1].label}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  details: { flex: 1, alignItems: 'center', gap: 3 },
  label: { color: colors.subtleText, fontSize: 13, flexShrink: 1 },
  amount: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  arrow: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  plot: { height: 152, marginVertical: 8 },
});
