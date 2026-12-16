import React, { useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Text } from '@rneui/themed';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { useFinancePreferences } from '../hooks/useFinancePreferences';
import { changeCategory, removeCategory, SUPPORTED_CURRENCIES } from '../utils/financePreferences';

export default function FinancePreferencesPanel() {
  const { preferences, ready, error, save } = useFinancePreferences();
  const [panel, setPanel] = useState<'currency' | 'categories' | null>(null);
  const [input, setInput] = useState('');
  const [editing, setEditing] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const commit = async (next: typeof preferences) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await save(next);
      setInput('');
      setEditing(undefined);
    } catch {
      Alert.alert('Unable to save', 'Your previous preferences have been retained.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const close = () => {
    if (lock.current) return;
    setPanel(null);
    setInput('');
    setEditing(undefined);
  };

  const categoryAction = (action: () => string[]) => {
    try {
      void commit({ ...preferences, categories: action() });
    } catch (e) {
      Alert.alert('Category', e instanceof Error ? e.message : 'Invalid name');
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Transaction preferences</Text>
      <Text style={styles.note}>Saved for your account on this device.</Text>
      <Pressable style={styles.row} disabled={!ready} onPress={() => setPanel('currency')}>
        <MaterialIcon name="payments" size={24} color="#2563EB" />
        <View style={styles.fill}>
          <Text style={styles.label}>Default currency</Text>
          <Text style={styles.note}>{preferences.currency}</Text>
        </View>
        <MaterialIcon name="chevron-right" size={24} color="#64748B" />
      </Pressable>
      <Pressable style={styles.row} disabled={!ready} onPress={() => setPanel('categories')}>
        <MaterialIcon name="category" size={24} color="#2563EB" />
        <View style={styles.fill}>
          <Text style={styles.label}>Manage categories</Text>
          <Text style={styles.note}>{preferences.categories.length} active categories</Text>
        </View>
        <MaterialIcon name="chevron-right" size={24} color="#64748B" />
      </Pressable>
      {!ready && (
        <Text style={styles.note}>
          {error ? 'Preferences could not be loaded.' : 'Sign in to load your preferences.'}
        </Text>
      )}
      <Modal visible={panel !== null} animationType="slide" onRequestClose={close} transparent>
        <View style={styles.backdrop}>
          <SafeAreaView style={styles.sheet} edges={['bottom']}>
            <Text h4>{panel === 'currency' ? 'Default currency' : 'Manage categories'}</Text>
            <Text style={styles.note}>
              {panel === 'currency'
                ? 'Applies to new transactions. Switch currency to see another ledger.'
                : 'Rename or remove categories for future use. Historical labels stay unchanged.'}
            </Text>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={panel === 'currency' ? 'Search currencies' : 'Category name'}
              style={styles.input}
              maxLength={80}
              editable={!busy}
              accessibilityLabel={panel === 'currency' ? 'Search currencies' : 'Category name'}
            />
            {panel === 'categories' && (
              <Button
                title={editing === undefined ? 'Add category' : 'Save name'}
                disabled={busy || !input.trim()}
                onPress={() =>
                  categoryAction(() => changeCategory(preferences.categories, input, editing))
                }
              />
            )}
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.list}>
              {panel === 'currency'
                ? SUPPORTED_CURRENCIES.filter((item) =>
                    (item.code + ' ' + item.name).toLowerCase().includes(input.toLowerCase())
                  ).map((item) => (
                    <Pressable
                      key={item.code}
                      style={styles.row}
                      disabled={busy}
                      onPress={() => void commit({ ...preferences, currency: item.code })}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: item.code === preferences.currency }}
                    >
                      <View style={styles.fill}>
                        <Text style={styles.label}>{item.code}</Text>
                        <Text style={styles.note}>{item.name}</Text>
                      </View>
                      {item.code === preferences.currency && (
                        <MaterialIcon name="check-circle" size={24} color="#2563EB" />
                      )}
                    </Pressable>
                  ))
                : preferences.categories.map((name) => (
                    <View key={name} style={styles.row}>
                      <Text style={[styles.label, styles.fill]}>{name}</Text>
                      <Pressable
                        style={styles.action}
                        disabled={busy}
                        accessibilityLabel={`Rename ${name}`}
                        onPress={() => {
                          setEditing(name);
                          setInput(name);
                        }}
                      >
                        <MaterialIcon name="edit" size={22} color="#2563EB" />
                      </Pressable>
                      <Pressable
                        style={styles.action}
                        disabled={busy}
                        accessibilityLabel={`Remove ${name}`}
                        onPress={() =>
                          Alert.alert(
                            'Remove category?',
                            'Existing transactions will not change.',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Remove',
                                style: 'destructive',
                                onPress: () => {
                                  categoryAction(() =>
                                    removeCategory(preferences.categories, name)
                                  );
                                },
                              },
                            ]
                          )
                        }
                      >
                        <MaterialIcon name="delete-outline" size={22} color="#B91C1C" />
                      </Pressable>
                    </View>
                  ))}
            </ScrollView>
            <Button title="Done" type="clear" onPress={close} disabled={busy} />
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
    gap: 8,
  },
  heading: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 16, fontWeight: '600', color: '#0F172A' },
  note: { fontSize: 13, color: '#475569', lineHeight: 19 },
  fill: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#CBD5E1',
  },
  action: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '86%',
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 12,
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: 12,
    color: '#0F172A',
  },
  list: { flexGrow: 0 },
});
