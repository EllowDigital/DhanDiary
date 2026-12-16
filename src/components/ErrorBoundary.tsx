import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, StyleSheet, Alert } from 'react-native';
import { Text, Button } from '@rneui/themed';
import * as Updates from 'expo-updates';
import MaterialIcon from '@expo/vector-icons/MaterialIcons';
import { colors } from '../utils/design';

interface Props {
  children: ReactNode;
}
interface State {
  hasError: boolean;
}

class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (__DEV__) console.warn('[ErrorBoundary]', error.name, info.componentStack);
  }

  handleRestart = async () => {
    try {
      if (Updates.isEnabled) {
        await Updates.reloadAsync();
      } else {
        this.setState({ hasError: false });
      }
    } catch {
      Alert.alert(
        'Restart unavailable',
        'Close and reopen DhanDiary. Your data has not been reset.'
      );
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <View style={styles.screen}>
        <View style={styles.card}>
          <MaterialIcon name="error-outline" size={44} color={colors.primary} />
          <Text style={styles.title}>Unable to load this view</Text>
          <Text style={styles.subtitle}>
            Try opening the workspace again. No local financial records will be cleared.
          </Text>
          <Button title="Try again" onPress={() => this.setState({ hasError: false })} />
          <Button title="Restart app" type="outline" onPress={this.handleRestart} />
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', padding: 24 },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 440,
    borderRadius: 24,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    padding: 24,
    gap: 16,
  },
  title: { fontSize: 24, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted, lineHeight: 22 },
});

export default ErrorBoundary;
