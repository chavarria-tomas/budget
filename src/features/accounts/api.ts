import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import { DEBIT_ACCOUNT_ID, STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from './constants';
import type { Account, BalanceSnapshot } from './types';

const SEED_ACCOUNTS: Account[] = [
  { id: DEBIT_ACCOUNT_ID, name: 'Debit', type: 'debit', currency: 'USD' },
  { id: STOCKS_ACCOUNT_ID, name: 'Stocks', type: 'stocks', currency: 'USD' },
  { id: ACCOUNT_401K_ID, name: '401k', type: '401k', currency: 'USD' },
];

export async function ensureSeedAccounts(db: BudgetDB): Promise<void> {
  const existing = await db.accounts.toArray();
  const existingIds = new Set(existing.map((a) => a.id));
  for (const account of SEED_ACCOUNTS) {
    if (!existingIds.has(account.id)) {
      await appendEvent(db, 'account', account.id, 'create', account);
    }
  }
}

export async function recordBalanceSnapshot(
  db: BudgetDB,
  input: Omit<BalanceSnapshot, 'id'>,
): Promise<void> {
  const id = crypto.randomUUID();
  await appendEvent(db, 'balanceSnapshot', id, 'create', { id, ...input });
}

export async function latestBalanceSnapshot(
  db: BudgetDB,
  accountId: string,
): Promise<BalanceSnapshot | undefined> {
  const snapshots = await db.balanceSnapshots.where('accountId').equals(accountId).toArray();
  if (snapshots.length === 0) return undefined;
  return snapshots.reduce((a, b) => (a.date >= b.date ? a : b));
}
