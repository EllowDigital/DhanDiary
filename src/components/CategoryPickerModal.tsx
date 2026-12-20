import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { getIconForCategory, validateCustomCategory } from '../constants/categories';
import type { CategoryRow } from '../db/categories';
import type { CategoryEdit } from '../hooks/useFinancePreferences';
import { colors } from '../utils/design';
import { FinanceSheet, SearchList } from './FinanceSheet';

type Icon = keyof typeof MaterialIcon.glyphMap;
type Kind = CategoryRow['type'];
const icons: Icon[] = [
  'category',
  'restaurant',
  'shopping-cart',
  'directions-car',
  'home',
  'receipt-long',
  'medical-services',
  'shopping-bag',
  'school',
  'movie',
  'fitness-center',
  'pets',
  'local-gas-station',
  'lightbulb',
  'flight',
  'card-giftcard',
  'work',
  'payments',
  'savings',
  'trending-up',
  'attach-money',
  'account-balance',
];
const palette = {
  Blue: colors.primary,
  Indigo: '#4F46E5',
  Violet: '#7E22CE',
  Rose: '#BE185D',
  Red: '#B91C1C',
  Amber: '#B45309',
  Green: '#047857',
  Teal: '#0F766E',
  Slate: '#475569',
};
const typeName = (type: Kind) => (type === 'expense' ? 'Expense' : 'Income');

function iconFor(name: string, icon?: string | null) {
  const candidate = icon ?? getIconForCategory(name);
  return Object.prototype.hasOwnProperty.call(MaterialIcon.glyphMap, candidate)
    ? (candidate as Icon)
    : 'category';
}

export function CategoryIcon({
  name,
  icon,
  color,
}: {
  name: string;
  icon?: string | null;
  color?: string | null;
}) {
  const tint = color || colors.primary;
  return (
    <View style={[styles.badge, { backgroundColor: tint + '14' }]}>
      <MaterialIcon name={iconFor(name, icon)} size={22} color={tint} />
    </View>
  );
}

type ModalProps = { visible: boolean; onClose: () => void; selected?: string | null };

// Report filters operate on historical labels, including archived and unlinked
// records. Transaction selection below uses active, owner-scoped IDs instead.
export default function CategoryPickerModal({
  visible,
  onClose,
  categories,
  selected,
  title = 'Filter by category',
  onSelect,
}: ModalProps & {
  categories: readonly string[];
  title?: string;
  onSelect: (label: string) => void;
}) {
  const labels = useMemo(() => [...new Set(categories)], [categories]);
  if (!visible) return null;
  return (
    <FinanceSheet title={title} onClose={onClose}>
      <SearchList
        data={labels}
        id={(name) => name}
        label={(name) => name}
        accessory={(name) => <CategoryIcon name={name} />}
        placeholder="Search categories"
        empty="No categories in this period."
        selected={selected}
        onSelect={onSelect}
      />
    </FinanceSheet>
  );
}

type CatalogProps = ModalProps & {
  categories: CategoryRow[];
  editCategory: (edit: CategoryEdit) => Promise<CategoryRow>;
} & (
    | { type: Kind; onSelect: (row: CategoryRow) => void }
    | { type?: undefined; onSelect?: undefined }
  );

export function CategoryCatalog(props: CatalogProps) {
  return props.visible ? <OpenCatalog {...props} /> : null;
}

function OpenCatalog({
  categories,
  onClose,
  type,
  selected,
  onSelect,
  editCategory,
}: CatalogProps) {
  const [archived, setArchived] = useState(false);
  const [filter, setFilter] = useState<Kind | 'all'>('all');
  const [feedback, setFeedback] = useState('');
  const [editing, setEditing] = useState<CategoryRow | 'new' | null>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const choices = useMemo(
    () =>
      categories.filter(
        (row) =>
          (!type || type === row.type) &&
          (filter === 'all' || filter === row.type) &&
          !!row.archived_at === archived
      ),
    [categories, type, archived, filter]
  );
  const title = editing
    ? editing === 'new'
      ? 'New category'
      : 'Edit category'
    : type
      ? typeName(type) + ' categories'
      : archived
        ? 'Archived categories'
        : 'Manage categories';

  async function save(edit: CategoryEdit) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const saved = await editCategory(edit);
      setEditing(null);
      if (onSelect) onSelect(saved);
      else {
        setFilter((previous) => (previous === 'all' ? previous : saved.type));
        setArchived(!!saved.archived_at);
        setFeedback(
          saved.archived_at
            ? 'Category archived'
            : editing !== 'new' && editing?.archived_at
              ? 'Category restored'
              : 'Category saved'
        );
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <FinanceSheet
      title={title}
      onClose={() => {
        if (lock.current) return;
        if (editing) setEditing(null);
        else onClose();
      }}
      back={!!editing}
      busy={busy}
    >
      {editing ? (
        <CategoryEditor
          existing={editing === 'new' ? undefined : editing}
          fixedType={type}
          busy={busy}
          save={save}
        />
      ) : (
        <SearchList
          key={archived ? 'archived' : 'active'}
          data={choices}
          id={(row) => row.id}
          label={(row) => row.name}
          detail={type ? undefined : (row) => typeName(row.type)}
          accessory={(row) => <CategoryIcon {...row} />}
          terms={(row) => row.name + ' ' + typeName(row.type)}
          placeholder="Search categories"
          empty={
            archived
              ? 'No archived categories.'
              : filter !== 'all'
                ? 'No categories for this type.'
                : 'Create a category to get started.'
          }
          selected={selected}
          onSelect={onSelect ?? setEditing}
          edit={!type}
          header={
            <View style={styles.listHeader}>
              <View style={styles.actions}>
                {!archived && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    style={styles.action}
                    onPress={() => {
                      setFeedback('');
                      setEditing('new');
                    }}
                  >
                    <MaterialIcon name="add" color={colors.primary} size={20} />
                    <Text style={styles.link}>New category</Text>
                  </Pressable>
                )}
                {!type && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    style={styles.action}
                    onPress={() => {
                      setFeedback('');
                      setArchived(!archived);
                    }}
                  >
                    <MaterialIcon
                      name={archived ? 'category' : 'archive'}
                      color={colors.primary}
                      size={20}
                    />
                    <Text style={styles.link}>{archived ? 'Show active' : 'Archived'}</Text>
                  </Pressable>
                )}
              </View>
              {!type && (
                <View style={styles.actions}>
                  {(['all', 'expense', 'income'] as const).map((value) => (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: filter === value }}
                      style={[styles.filter, filter === value && styles.active]}
                      onPress={() => setFilter(value)}
                    >
                      <Text style={filter === value ? styles.link : styles.label}>
                        {value === 'all' ? 'All' : typeName(value)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {!!feedback && (
                <Text style={styles.note} accessibilityLiveRegion="polite">
                  {feedback}
                </Text>
              )}
            </View>
          }
        />
      )}
    </FinanceSheet>
  );
}

function CategoryEditor({
  existing,
  fixedType,
  busy,
  save,
}: {
  existing?: CategoryRow;
  fixedType?: Kind;
  busy: boolean;
  save: (edit: CategoryEdit) => Promise<void>;
}) {
  const [name, setName] = useState(existing?.name ?? '');
  const [type, setType] = useState<Kind>(existing?.type ?? fixedType ?? 'expense');
  const [icon, setIcon] = useState(existing?.icon ?? null);
  const [color, setColor] = useState(existing?.color ?? null);
  const [error, setError] = useState('');
  const dirty =
    existing && (existing.name !== name || existing.icon !== icon || existing.color !== color);

  async function commit(toggleArchive = false) {
    setError('');
    try {
      validateCustomCategory(name.normalize('NFC'));
    } catch {
      setError('Use 1 to 80 characters without line breaks.');
      return;
    }
    try {
      await save({
        id: existing?.id,
        updated_at: existing?.updated_at,
        name,
        type,
        icon,
        color,
        archived_at: toggleArchive
          ? existing?.archived_at
            ? null
            : new Date().toISOString()
          : existing?.archived_at,
      });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '';
      setError(
        message.includes('already exists')
          ? 'This name is in use. Check archived categories or choose another name.'
          : message.startsWith('Category changed')
            ? 'This category changed. Go back and reopen it before editing.'
            : 'Could not save the category. Please try again.'
      );
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
      {existing || fixedType ? (
        <Text style={styles.label}>
          {typeName(type)}
          {existing?.archived_at ? ' · Archived' : ''}
        </Text>
      ) : (
        <View style={styles.actions}>
          {(['expense', 'income'] as const).map((value) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: type === value }}
              disabled={busy}
              onPress={() => setType(value)}
              style={[styles.type, type === value && styles.active]}
            >
              <Text style={type === value ? styles.link : styles.label}>{typeName(value)}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.name}>
        <CategoryIcon name={name} icon={icon} color={color} />
        <TextInput
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError('');
          }}
          maxLength={80}
          editable={!busy}
          style={styles.input}
          placeholder="Category name"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Category name"
          returnKeyType="done"
        />
      </View>
      <Text style={styles.label}>Icon</Text>
      <View style={styles.options}>
        {icons.map((value) => {
          const chosen = iconFor(name, icon) === value;
          return (
            <Pressable
              key={value}
              style={[styles.option, chosen && styles.active]}
              accessibilityRole="radio"
              accessibilityLabel={value.replace(/-/g, ' ')}
              accessibilityState={{ checked: chosen }}
              disabled={busy}
              onPress={() => setIcon(value)}
            >
              <MaterialIcon
                name={value}
                color={chosen ? (color ?? colors.primary) : colors.strongMuted}
                size={23}
              />
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>Color</Text>
      <View style={styles.options}>
        {Object.entries(palette).map(([label, value]) => {
          const chosen = (color ?? colors.primary) === value;
          return (
            <Pressable
              key={label}
              style={styles.option}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: chosen }}
              disabled={busy}
              onPress={() => setColor(value)}
            >
              <View style={[styles.swatch, { backgroundColor: value }]}>
                {chosen && <MaterialIcon name="check" color={colors.white} size={20} />}
              </View>
            </Pressable>
          );
        })}
      </View>
      {!!existing && (
        <Text style={styles.note}>
          Existing transactions keep their original labels. Archived categories can be restored
          here.
        </Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Save category"
        accessibilityState={{ disabled: busy || !name.trim(), busy }}
        disabled={busy || !name.trim()}
        onPress={() => void commit()}
        style={[styles.save, (!name.trim() || busy) && styles.disabled]}
      >
        {busy ? (
          <ActivityIndicator color={colors.white} />
        ) : (
          <Text style={styles.saveText}>Save category</Text>
        )}
      </Pressable>
      {!!existing && !dirty && (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={styles.action}
          onPress={() => void commit(true)}
        >
          <MaterialIcon
            name={existing.archived_at ? 'unarchive' : 'archive'}
            size={20}
            color={colors.primary}
          />
          <Text style={styles.link}>
            {existing.archived_at ? 'Restore category' : 'Archive category'}
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    height: 40,
    borderRadius: 12,
  },
  listHeader: { gap: 6 },
  filter: {
    flexGrow: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 8,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    minHeight: 48,
    gap: 6,
  },
  link: { color: colors.primary, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  label: { color: colors.strongMuted, fontWeight: '700', fontSize: 15 },
  form: { gap: 14, paddingBottom: 28 },
  type: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    minHeight: 48,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  name: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
    minHeight: 50,
    paddingHorizontal: 12,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  option: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
  },
  active: { backgroundColor: colors.softCard, borderColor: colors.primary, borderWidth: 1.5 },
  swatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { color: colors.subtleText, lineHeight: 20 },
  error: { color: '#B91C1C', fontWeight: '600' },
  save: {
    minHeight: 52,
    padding: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  disabled: { opacity: 0.5 },
  saveText: { color: colors.white, fontSize: 16, fontWeight: '700' },
});
