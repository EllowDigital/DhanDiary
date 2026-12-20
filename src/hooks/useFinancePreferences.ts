import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCategories, saveCategory, type CategoryRow } from '../db/categories';
import {
  loadFinancePreferences,
  saveFinancePreferences,
  type CurrencySettings,
} from '../db/financePreferences';
import { getSession } from '../db/session';
import { scheduleSync } from '../services/syncManager';
import { getIsSigningOut } from '../utils/authBoundary';
import { DEFAULT_FINANCE_PREFERENCES } from '../utils/financePreferences';
import { useAuth } from './useAuth';

const emptyCategories: CategoryRow[] = [];
export type CategoryEdit = Pick<CategoryRow, 'type' | 'name' | 'icon' | 'color'> &
  Partial<Pick<CategoryRow, 'id' | 'updated_at' | 'archived_at'>>;

export const useFinancePreferences = () => {
  const { user, loading } = useAuth();
  const ownerId = loading ? null : (user?.id ?? null);
  const client = useQueryClient();
  const preferenceKey = ['finance-preferences', ownerId];
  const categoryKey = ['categories', ownerId];

  const settings = useQuery({
    queryKey: preferenceKey,
    enabled: !!ownerId,
    networkMode: 'always',
    staleTime: Infinity,
    retry: false,
    queryFn: () => {
      if (!ownerId) throw new Error('Sign in to manage preferences.');
      return loadFinancePreferences(ownerId, user?.clerk_id);
    },
  });
  const catalog = useQuery({
    queryKey: categoryKey,
    enabled: !!ownerId && settings.isSuccess,
    networkMode: 'always',
    staleTime: Infinity,
    retry: false,
    queryFn: () => {
      if (!ownerId) throw new Error('Sign in to manage categories.');
      return getCategories(ownerId);
    },
  });
  const categories = catalog.data ?? emptyCategories;
  const preferences = useMemo(() => {
    if (!settings.data) return DEFAULT_FINANCE_PREFERENCES;
    const active = categories.filter((item) => !item.archived_at);
    return { ...settings.data, categories: [...new Set(active.map((item) => item.name))] };
  }, [settings.data, categories]);
  const settingsReady = !!ownerId && settings.isSuccess;
  const catalogReady = settingsReady && catalog.isSuccess;
  const settingsError = settings.isError || (!loading && !ownerId);

  async function currentOwner(ready: boolean) {
    const session = await getSession();
    if (
      getIsSigningOut() ||
      !ready ||
      !ownerId ||
      session?.id !== ownerId ||
      session?.clerk_id !== user?.clerk_id
    ) {
      throw new Error('Reopen this screen to continue.');
    }
    return ownerId;
  }

  async function save(changes: Partial<CurrencySettings>) {
    const owner = await currentOwner(settingsReady);
    const next = await saveFinancePreferences(owner, changes);
    await client.cancelQueries({ queryKey: preferenceKey, exact: true });
    client.setQueryData(preferenceKey, next);
  }

  async function editCategory(edit: CategoryEdit) {
    const owner = await currentOwner(catalogReady);
    const saved = await saveCategory({ ...edit, user_id: owner });
    await client.invalidateQueries({ queryKey: categoryKey });
    void scheduleSync({ source: 'auto' }).catch(() => {});
    return saved;
  }

  return {
    user,
    ownerId,
    ready: catalogReady,
    error: settingsError || catalog.isError,
    settingsReady,
    settingsError,
    catalogReady,
    catalogError: catalog.isError,
    retryCatalog: () => catalog.refetch(),
    preferences,
    categories,
    save,
    editCategory,
    retry: () => (settings.isSuccess ? catalog.refetch() : settings.refetch()),
  };
};
