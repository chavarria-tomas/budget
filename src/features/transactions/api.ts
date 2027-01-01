import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import { resolveRate } from '../../core/fx/fxCache';
import { DEBIT_ACCOUNT_ID } from '../accounts/constants';
import type { Transaction } from './types';

export interface TransactionSplitInput {
  categoryId: string;
  amountOriginal: number;
}

export interface TransactionFormInput {
  date: string;
  payee?: string;
  notes?: string;
  amountOriginal: number; // transaction total — must equal the sum of `splits`
  currency: string;
  splits: TransactionSplitInput[];
  isTransfer: boolean;
  transferAccountId?: string;
  needsConfirmation?: boolean; // set by the recurring auto-poster; manual entries are always confirmed
  recurringRuleId?: string;
  tags?: string[];
}

// Tries to resolve the FX rate live at save time; only falls back to `pending` if the
// lookup itself fails (offline, timeout, unsupported currency) — it never blocks the
// save either way.
async function buildTransactionPayload(
  db: BudgetDB,
  id: string,
  input: TransactionFormInput,
): Promise<Transaction> {
  const { status, rate } = await resolveRate(db, input.date, input.currency);
  const amountUsd = status === 'resolved' && rate !== null ? input.amountOriginal * rate : null;

  return {
    id,
    accountId: DEBIT_ACCOUNT_ID,
    date: input.date,
    payee: input.payee?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    splits: input.splits.map((s) => ({
      categoryId: s.categoryId,
      amountOriginal: s.amountOriginal,
      amountUsd: status === 'resolved' && rate !== null ? s.amountOriginal * rate : null,
    })),
    amountOriginal: input.amountOriginal,
    currency: input.currency,
    amountUsd,
    fxStatus: status,
    isTransfer: input.isTransfer,
    transferAccountId: input.isTransfer ? input.transferAccountId : undefined,
    needsConfirmation: input.needsConfirmation ?? false,
    recurringRuleId: input.recurringRuleId,
    tags: input.tags && input.tags.length > 0 ? input.tags : undefined,
  };
}

export async function confirmTransaction(db: BudgetDB, id: string): Promise<void> {
  const current = await db.transactions.get(id);
  if (!current) return;
  await appendEvent(db, 'transaction', id, 'update', { ...current, needsConfirmation: false });
}

export async function createTransaction(db: BudgetDB, input: TransactionFormInput): Promise<string> {
  const id = crypto.randomUUID();
  await appendEvent(db, 'transaction', id, 'create', await buildTransactionPayload(db, id, input));
  return id;
}

export async function updateTransaction(
  db: BudgetDB,
  id: string,
  input: TransactionFormInput,
): Promise<void> {
  await appendEvent(db, 'transaction', id, 'update', await buildTransactionPayload(db, id, input));
}

export async function deleteTransaction(db: BudgetDB, id: string): Promise<void> {
  await appendEvent(db, 'transaction', id, 'delete', {});
}

/**
 * Deletes every transaction via normal delete events (so the removal syncs to other
 * devices/Sheets like any other edit) while leaving envelopes, categories, accounts,
 * and recurring rules untouched. Sequential, matching importCsv's bulk-write pattern,
 * rather than Promise.all, since each appendEvent call already serializes on shared
 * Dexie tables.
 */
export async function deleteAllTransactions(db: BudgetDB): Promise<number> {
  const ids = await db.transactions.toCollection().primaryKeys();
  for (const id of ids) {
    await appendEvent(db, 'transaction', id as string, 'delete', {});
  }
  return ids.length;
}

/** Retries FX resolution for one pending transaction. Returns whether it resolved. */
export async function retryFxForTransaction(db: BudgetDB, id: string): Promise<boolean> {
  const tx = await db.transactions.get(id);
  if (!tx || tx.fxStatus !== 'pending') return false;

  const { status, rate } = await resolveRate(db, tx.date, tx.currency);
  if (status !== 'resolved' || rate === null) return false;

  await appendEvent(db, 'transaction', id, 'update', {
    ...tx,
    amountUsd: tx.amountOriginal * rate,
    fxStatus: 'resolved' as const,
    splits: tx.splits.map((s) => ({ ...s, amountUsd: s.amountOriginal * rate })),
  });
  return true;
}

/** Gives up on converting a transaction — stops it from showing as perpetually pending. */
export async function markFxOriginalOnly(db: BudgetDB, id: string): Promise<void> {
  const tx = await db.transactions.get(id);
  if (!tx) return;
  await appendEvent(db, 'transaction', id, 'update', { ...tx, fxStatus: 'original-only' as const });
}

/** Sweeps every pending transaction and retries FX resolution — run on app bootstrap. */
export async function resolvePendingTransactions(db: BudgetDB): Promise<number> {
  const pending = (await db.transactions.toArray()).filter((t) => t.fxStatus === 'pending');
  let resolvedCount = 0;
  for (const tx of pending) {
    if (await retryFxForTransaction(db, tx.id)) resolvedCount++;
  }
  return resolvedCount;
}
