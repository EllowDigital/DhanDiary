import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toLocalEntry, type LocalEntry } from '../db/entries';
import { getSession } from '../db/session';
import {
  addTransaction,
  deleteTransaction,
  getTransactionsByUser,
  updateTransaction,
} from '../db/transactions';
import { scheduleSync } from '../services/syncManager';
import { getIsSigningOut } from '../utils/authBoundary';
import { subscribeEntries } from '../utils/dbEvents';
import { supportsLedgerCurrency } from '../utils/financePreferences';
import { toCanonical } from '../utils/transactionType';
import { uuidv4 } from '../utils/uuid';
import { useAuth } from './useAuth';

type AddEntry = Pick<LocalEntry, 'type' | 'amount'> &
  Partial<
    Pick<
      LocalEntry,
      'amount_minor' | 'amount_scale' | 'category_id' | 'category' | 'note' | 'date' | 'currency'
    >
  > & {
    local_id?: string;
  };
type Updates = Partial<Omit<LocalEntry, 'date'>> & { date?: string | Date | null };

function isoDate(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Enter a valid transaction date.');
  return date.toISOString();
}

export function useEntries(userId?: string | null) {
  const { user, loading } = useAuth();
  const owner = user?.id && (userId === undefined || userId === user.id) ? user.id : null;
  const activeOwner = useRef(owner);
  activeOwner.current = owner;
  const client = useQueryClient();
  const key = ['entries', owner] as const;

  async function verifyOwner() {
    if (!owner || activeOwner.current !== owner || getIsSigningOut())
      throw new Error('Open your account first.');
    const current = await getSession();
    if (
      activeOwner.current !== owner ||
      getIsSigningOut() ||
      current?.id !== owner ||
      current?.clerk_id !== user?.clerk_id
    ) {
      throw new Error('Your account changed. Reopen this screen to continue.');
    }
    return owner;
  }

  const ledger = useQuery({
    queryKey: key,
    queryFn: async () => (await getTransactionsByUser(await verifyOwner())).map(toLocalEntry),
    enabled: !!owner,
    networkMode: 'always',
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!owner) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeEntries(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void client.invalidateQueries({ queryKey: ['entries', owner] });
      }, 160);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [client, owner]);

  async function committed() {
    await client.invalidateQueries({ queryKey: key });
    if (activeOwner.current === owner && !getIsSigningOut()) {
      void scheduleSync({ source: 'auto' }).catch(() => {});
    }
  }

  const create = useMutation({
    networkMode: 'always',
    mutationFn: async (entry: AddEntry) => {
      const ownerId = await verifyOwner();
      const currency = entry.currency || 'INR';
      if (!supportsLedgerCurrency(currency)) throw new Error('Select a supported currency.');
      return addTransaction({
        id: entry.local_id && /^[\da-f-]{36}$/i.test(entry.local_id) ? entry.local_id : uuidv4(),
        user_id: ownerId,
        type: toCanonical(entry.type),
        amount: entry.amount,
        amount_minor: entry.amount_minor,
        amount_scale: entry.amount_scale,
        category: entry.category,
        category_id: entry.category_id,
        currency,
        note: entry.note,
        date: entry.date == null ? undefined : isoDate(entry.date),
      });
    },
    onSuccess: committed,
  });
  const edit = useMutation({
    networkMode: 'always',
    mutationFn: async ({ local_id, updates }: { local_id: string; updates: Updates }) => {
      await updateTransaction({
        id: local_id,
        user_id: await verifyOwner(),
        amount: updates.amount,
        amount_minor: updates.amount_minor,
        amount_scale: updates.amount_scale,
        type: updates.type === undefined ? undefined : toCanonical(updates.type),
        category: updates.category,
        category_id: updates.category_id,
        note: updates.note,
        date: updates.date == null ? undefined : isoDate(updates.date),
        updated_at: typeof updates.updated_at === 'number' ? updates.updated_at : undefined,
      });
    },
    onSuccess: committed,
  });
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => deleteTransaction(id, await verifyOwner()),
    onSuccess: committed,
  });
  return {
    entries: owner ? ledger.data : undefined,
    error: ledger.error,
    isLoading: loading || ledger.isLoading,
    isRefetching: ledger.isRefetching,
    refetch: ledger.refetch,
    addEntry: create.mutateAsync,
    updateEntry: edit.mutateAsync,
    deleteEntry: remove.mutateAsync,
  };
}
