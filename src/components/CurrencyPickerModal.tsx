import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Text } from '@rneui/themed';

type Props = {
  visible: boolean;
  currency: string;
  onClose: () => void;
};

// Do not allow foreign-currency writes before all ledger totals and sync paths support them.
export default function CurrencyPickerModal({ visible, currency, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <Text h4>Transaction currency</Text>
          <Text style={styles.code}>{currency}</Text>
          <Text style={styles.note}>
            New transactions currently support INR (Indian Rupee). Existing currency values are
            retained when editing. Other currencies will be available after the financial summary
            and secure sync upgrade.
          </Text>
          <Button title="Done" onPress={onClose} />
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: '#fff',
    padding: 20,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    gap: 16,
  },
  code: { fontSize: 24, fontWeight: '700', color: '#0F172A' },
  note: { color: '#475569', lineHeight: 22 },
});
