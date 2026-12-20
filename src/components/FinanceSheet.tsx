import React, { useMemo, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { colors } from '../utils/design';

export function FinanceSheet({
  title,
  onClose,
  children,
  busy,
  back,
}: React.PropsWithChildren<{
  title: string;
  onClose: () => void;
  busy?: boolean;
  back?: boolean;
}>) {
  const { height } = useWindowDimensions();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
          <SafeAreaView style={[styles.sheet, height < 540 && styles.compact]} edges={['bottom']}>
            <View style={styles.header}>
              <Text style={styles.heading} accessibilityRole="header">
                {title}
              </Text>
              <Pressable
                accessibilityLabel={back ? 'Back to categories' : 'Close'}
                accessibilityRole="button"
                disabled={busy}
                onPress={onClose}
                style={styles.action}
              >
                <MaterialIcon
                  name={back ? 'arrow-back' : 'close'}
                  size={24}
                  color={colors.strongMuted}
                />
              </Pressable>
            </View>
            {children}
          </SafeAreaView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

type SearchListProps<T> = {
  data: readonly T[];
  id: (item: T) => string;
  label: (item: T) => string;
  detail?: (item: T) => string;
  accessory?: (item: T) => React.ReactNode;
  terms?: (item: T) => string;
  onSelect: (item: T) => void;
  selected?: string | null;
  placeholder: string;
  empty: string;
  busy?: boolean;
  header?: React.ReactNode;
  edit?: boolean;
};

export function SearchList<T>({
  data,
  id,
  label,
  detail,
  accessory,
  terms,
  onSelect,
  selected,
  placeholder,
  empty,
  busy,
  header,
  edit,
}: SearchListProps<T>) {
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const needle = fold(query.trim());
    return needle ? data.filter((item) => fold((terms ?? label)(item)).includes(needle)) : data;
  }, [query, data, terms, label]);
  return (
    <>
      <View style={styles.search}>
        <MaterialIcon name="search" size={22} color={colors.muted} />
        <TextInput
          accessibilityLabel={placeholder}
          placeholder={placeholder}
          placeholderTextColor={colors.subtleText}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          value={query}
          onChangeText={setQuery}
          style={styles.input}
        />
        {!!query && (
          <Pressable
            accessibilityLabel="Clear search"
            accessibilityRole="button"
            style={styles.action}
            onPress={() => setQuery('')}
          >
            <MaterialIcon name="cancel" size={20} color={colors.muted} />
          </Pressable>
        )}
      </View>
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.content}
        data={matches}
        keyExtractor={id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header ? <View>{header}</View> : undefined}
        ListEmptyComponent={
          <Text style={styles.empty} accessibilityLiveRegion="polite">
            {query.trim() ? 'No matches. Try another search.' : empty}
          </Text>
        }
        renderItem={({ item }) => {
          const checked = selected === id(item);
          const description = detail?.(item);
          return (
            <Pressable
              accessibilityRole={edit ? 'button' : 'radio'}
              accessibilityState={{ checked: edit ? undefined : checked, disabled: busy }}
              accessibilityLabel={[edit ? 'Edit' : '', label(item), description]
                .filter(Boolean)
                .join(' ')}
              disabled={busy}
              style={({ pressed }) => [styles.row, (pressed || checked) && styles.highlight]}
              onPress={() => onSelect(item)}
            >
              {accessory?.(item)}
              <View style={styles.fill}>
                <Text style={styles.label}>{label(item)}</Text>
                {!!description && <Text style={styles.detail}>{description}</Text>}
              </View>
              {edit ? (
                <MaterialIcon name="edit" size={20} color={colors.primary} />
              ) : (
                checked && <MaterialIcon name="check-circle" size={24} color={colors.primary} />
              )}
            </Pressable>
          );
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop },
  safe: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    height: '92%',
    maxHeight: 840,
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 10,
  },
  compact: { height: '100%', paddingTop: 0, gap: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { flex: 1, fontWeight: '800', fontSize: 20, color: colors.text },
  action: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
  search: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: colors.surfaceMuted,
    paddingLeft: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: { flex: 1, fontSize: 16, color: colors.text, minHeight: 48 },
  list: { flex: 1 },
  content: { paddingBottom: 20 },
  empty: { padding: 22, textAlign: 'center', color: colors.subtleText },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 12,
  },
  highlight: { backgroundColor: colors.softCard },
  fill: { flex: 1, gap: 2 },
  label: { fontSize: 16, fontWeight: '600', color: colors.text },
  detail: { color: colors.subtleText, fontSize: 14 },
});
