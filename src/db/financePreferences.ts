import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import {
  normalizePreferences,
  suggestCurrency,
  supportsLedgerCurrency,
  type FinancePreferences,
} from '../utils/financePreferences';
import { seedCategories } from './categories';
import { initDB } from './sqlite';
import { atomic, getFirstAsync, runAsync } from './sqliteClient';

export type CurrencySettings = Pick<
  FinancePreferences,
  'country' | 'currency' | 'reportingCurrency'
>;

const key = (owner: string) => 'finance_preferences_v2:' + owner;

// Never persist the flattened category list. It would lose archived state,
// per-type choices and IDs on the next load.
const encode = ({ country, currency, reportingCurrency }: CurrencySettings) =>
  JSON.stringify({ country, currency, reportingCurrency });

function normalize(saved: Partial<FinancePreferences>, existing: boolean) {
  const [device] = getLocales();
  const region = device?.regionCode ?? '';
  const suggested = suggestCurrency(saved.country ?? region);
  const currency =
    !existing && !saved.currency && suggested && !supportsLedgerCurrency(suggested)
      ? 'INR'
      : saved.currency;
  return normalizePreferences(
    { ...saved, currency },
    region,
    device?.languageTag ?? 'en',
    existing
  );
}

export async function loadFinancePreferences(owner: string, subject?: string | null) {
  if (!owner) throw new Error('Sign in to manage preferences.');
  await initDB();
  const stored = await getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', [
    key(owner),
  ]);
  if (stored) return normalize(JSON.parse(stored.value), true);

  // Only the original Clerk subject may import its own v1 choices. Keep the
  // old key intact for rollback. Seeding is idempotent across interrupted upgrades.
  const previous = subject ? await AsyncStorage.getItem('finance_preferences_v1:' + subject) : null;
  const existing =
    previous !== null ||
    !!(await getFirstAsync('SELECT 1 FROM transactions WHERE user_id = ? LIMIT 1', [owner]));
  const preferences = normalize(previous === null ? {} : JSON.parse(previous), existing);
  await seedCategories(owner, preferences.categories);
  // Save the initial suggestion once. Returning users with a new transaction
  // must not switch back to the legacy default on the next launch.
  await runAsync('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING', [
    key(owner),
    encode(preferences),
  ]);
  const initialized = await getFirstAsync<{ value: string }>(
    'SELECT value FROM meta WHERE key = ?',
    [key(owner)]
  );
  if (!initialized) throw new Error('Preferences are unavailable.');
  return normalize(JSON.parse(initialized.value), true);
}

// Applying only the changed fields inside SQLite prevents an older screen or
// concurrent update from overwriting a setting the user already saved.
export async function saveFinancePreferences(owner: string, changes: Partial<CurrencySettings>) {
  if (!owner) throw new Error('Sign in to manage preferences.');
  await initDB();
  return atomic(async (db) => {
    const stored = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM meta WHERE key = ?',
      [key(owner)]
    );
    if (!stored) throw new Error('Preferences are unavailable.');
    const current = normalize(JSON.parse(stored.value), true);
    const next = normalize(
      {
        country: changes.country ?? current.country,
        currency: changes.currency ?? current.currency,
        reportingCurrency: changes.reportingCurrency ?? current.reportingCurrency,
      },
      true
    );
    if (encode(current) !== encode(next)) {
      await db.runAsync('UPDATE meta SET value = ? WHERE key = ?', [encode(next), key(owner)]);
    }
    return next;
  });
}
