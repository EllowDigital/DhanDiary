import React, { useEffect, useState } from 'react';
import { Modal, View, StyleSheet, FlatList, TouchableOpacity, TextInput } from 'react-native';
import { Text, Button } from '@rneui/themed';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ALLOWED_CATEGORIES,
  getIconForCategory,
  validateCustomCategory,
} from '../constants/categories';
import type { Category } from '../constants/categories';

const CategoryPickerModal = ({
  visible,
  onClose,
  onSelect,
  additionalCategories = [],
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (c: Category) => void;
  additionalCategories?: readonly string[];
}) => {
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) {
      setSearch('');
      setError('');
    }
  }, [visible]);

  const available = Array.from(
    new Set([...ALLOWED_CATEGORIES, ...additionalCategories].filter(Boolean))
  );
  const categories = available.filter((item) =>
    item.toLowerCase().includes(search.trim().toLowerCase())
  );
  const exactMatch = available.some((item) => item.toLowerCase() === search.trim().toLowerCase());
  const createCategory = () => {
    try {
      onSelect(validateCustomCategory(search));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid category name');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.container} edges={['bottom']}>
          <Text h4 style={styles.heading}>
            Select Category
          </Text>
          <TextInput
            accessibilityLabel="Search categories"
            placeholder="Search or enter a custom category"
            value={search}
            onChangeText={(value) => {
              setSearch(value);
              setError('');
            }}
            maxLength={80}
            style={styles.search}
            autoCorrect={false}
            returnKeyType="search"
          />
          {!!search.trim() && !exactMatch && (
            <Button
              title={`Use custom category: ${search.trim()}`}
              type="outline"
              onPress={createCategory}
            />
          )}
          {!!error && <Text style={styles.error}>{error}</Text>}
          <FlatList
            data={categories}
            keyExtractor={(item) => item}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.empty}>No matching categories.</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={item}
                style={styles.item}
                onPress={() => onSelect(item)}
              >
                <MaterialIcon name={getIconForCategory(item) as any} size={20} />
                <Text style={styles.itemLabel}>{item}</Text>
              </TouchableOpacity>
            )}
          />
          <Button title="Close" type="clear" onPress={onClose} />
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    maxHeight: '80%',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  heading: { textAlign: 'center', marginBottom: 12 },
  search: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 48,
    color: '#0F172A',
    marginBottom: 8,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: 12,
  },
  itemLabel: { marginLeft: 12, flex: 1 },
  empty: { textAlign: 'center', paddingVertical: 20 },
  error: { color: '#B91C1C', paddingVertical: 8 },
});

export default CategoryPickerModal;
