import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { normalizePreferences, type FinancePreferences } from '../utils/financePreferences';
import { seedCategories } from './categories';
import { initDB } from './sqlite';
import { getFirstAsync, runAsync } from './sqliteClient';

export type CurrencySettings = Pick<FinancePreferences, 'country' | 'currency' | 'reportingCurrency'>;

const key = (owner: string) => 'finance_preferences_v2:' + owner;

// Never persist the flattened category list. It would lose archived state,
// per-type choices and IDs on the next load.
const encode = ({ country, currency, reportingCurrency }: CurrencySettings) =>
  JSON.stringify({ country, currency, reportingCurrency });

function normalize(saved: Partial<FinancePreferences>, existing: boolean) {
  const [device] = getLocales();
  return normalizePreferences(saved, device.regionCode ?? '', device.languageTag, existing);
}

export async function loadFinancePreferences(owner: string, subject?: string | null) {
  if (!owner) throw new Error('Sign in to manage preferences.');
  await initDB();
  const stored = await getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', [key(owner)]);
  if (stored) return normalize(JSON.parse(stored.value), true);

  // Only the original Clerk subject may import its own v1 choices. Keep the
  // old key intact for rollback. Seeding is idempotent across interrupted upgrades.
  const previous = subject ? await AsyncStorage.getItem('finance_preferences_v1:' + subject) : null;
  const existing = previous !== null || !!(await getFirstAsync(
    'SELECT 1 FROM transactions WHERE user_id = ? LIMIT 1', [owner]
  ));
  const preferences = normalize(previous === null ? {} : JSON.parse(previous), existing);
  await seedCategories(owner, preferences.categories);
  // Save the initial suggestion once. Returning users with a new transaction
  // must not switch back to the legacy default on the next launch.
  await runAsync('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING', [
    key(owner), encode(preferences),
  ]);
  return preferences;
}

export async function saveFinancePreferences(owner: string, settings: CurrencySettings) {
  if (!owner) throw new Error('Sign in to manage preferences.');
  const next = normalize(settings, true);
  await initDB();
  const result = await runAsync('UPDATE meta SET value = ? WHERE key = ?', [encode(next), key(owner)]);
  if (!result.changes) throw new Error('Preferences are unavailable.');
  return next;
}
