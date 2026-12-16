import { useAuth } from '@clerk/clerk-expo';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_FINANCE_PREFERENCES,
  FinancePreferences,
  supportsLedgerCurrency,
} from '../utils/financePreferences';

export const useFinancePreferences = () => {
  const { userId, isLoaded } = useAuth();
  const client = useQueryClient();
  const key = ['finance-preferences', userId];
  const result = useQuery({
    queryKey: key,
    enabled: Boolean(isLoaded && userId),
    staleTime: Infinity,
    queryFn: async (): Promise<FinancePreferences> => {
      if (!userId) throw new Error('Sign in to manage preferences.');
      const raw = await AsyncStorage.getItem('finance_preferences_v1:' + userId);
      if (!raw) return DEFAULT_FINANCE_PREFERENCES;
      const parsed = JSON.parse(raw) as FinancePreferences;
      if (
        !supportsLedgerCurrency(parsed.currency) ||
        !Array.isArray(parsed.categories) ||
        !parsed.categories.length ||
        parsed.categories.some((name) => typeof name !== 'string' || !name.trim())
      ) {
        throw new Error('Invalid saved preferences. No changes were made.');
      }
      return parsed;
    },
  });

  const save = async (next: FinancePreferences) => {
    if (!userId || !result.data) throw new Error('Preferences are not loaded.');
    await AsyncStorage.setItem('finance_preferences_v1:' + userId, JSON.stringify(next));
    client.setQueryData(key, next);
  };

  return {
    preferences: result.data || DEFAULT_FINANCE_PREFERENCES,
    ready: Boolean(userId && result.isSuccess),
    error: result.isError,
    save,
  };
};
