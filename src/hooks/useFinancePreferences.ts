import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCategories, saveCategory, type CategoryRow } from '../db/categories';
import { loadFinancePreferences, saveFinancePreferences, type CurrencySettings } from '../db/financePreferences';
import { getSession } from '../db/session';
import { scheduleSync } from '../services/syncManager';
import { DEFAULT_FINANCE_PREFERENCES } from '../utils/financePreferences';
import { useAuth } from './useAuth';

const emptyCategories: CategoryRow[] = [];
export type CategoryEdit = Pick<CategoryRow, 'type' | 'name' | 'icon' | 'color'> &
  Partial<Pick<CategoryRow, 'id' | 'updated_at' | 'archived_at'>>;

export const useFinancePreferences = () => {
  const { user, loading } = useAuth();
  const ownerId = loading ? null : user?.id ?? null;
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
  const ready = !!ownerId && settings.isSuccess && catalog.isSuccess;

  async function currentOwner() {
    if (!ready || !ownerId || (await getSession())?.id !== ownerId) {
      throw new Error('Reopen this screen to continue.');
    }
    return ownerId;
  }

  async function save(changes: Partial<CurrencySettings>) {
    const owner = await currentOwner();
    const next = await saveFinancePreferences(owner, { ...preferences, ...changes });
    client.setQueryData(preferenceKey, next);
    await client.invalidateQueries({ queryKey: preferenceKey });
  }

  async function editCategory(edit: CategoryEdit) {
    const owner = await currentOwner();
    const saved = await saveCategory({ ...edit, user_id: owner });
    await client.invalidateQueries({ queryKey: categoryKey });
    void scheduleSync({ source: 'auto' }).catch(() => {});
    return saved;
  }

  return {
    user,
    ownerId,
    ready,
    error: settings.isError || catalog.isError || (!loading && !ownerId),
    preferences,
    categories,
    save,
    editCategory,
    retry: () => settings.isSuccess ? catalog.refetch() : settings.refetch(),
  };
};
