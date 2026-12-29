import { todayISO } from '../../core/period';
import type { Transaction } from '../transactions/types';
import type { BalanceSnapshot } from '../accounts/types';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';

export interface NetWorthPoint {
  date: string;
  netWorth: number;
  debitBalance: number;
  pendingIncoming: number;
}

/**
 * A future-dated transaction with a positive (money-in) amount hasn't actually arrived
 * yet, so it shouldn't inflate the balance before it happens — see `pendingIncoming`.
 * Future-dated expenses are NOT deferred: once a bill's been recorded, excluding it
 * would make the balance look falsely healthy. Shared by computeNetWorthSeries and
 * AccountsPage's debit balance so the two never drift apart on this rule.
 */
export function isCountedInBalance(tx: Pick<Transaction, 'date' | 'amountUsd'>, asOfDate: string): boolean {
  if (tx.amountUsd === null) return false;
  return !(tx.date > asOfDate && tx.amountUsd > 0);
}

/**
 * One point per date anything happened (a transaction or a balance snapshot). Debit
 * contributes its running cumulative balance; Stocks/401k carry forward their most
 * recent snapshot (0 until the first one is recorded) rather than interpolating.
 */
export function computeNetWorthSeries(
  transactions: Transaction[],
  snapshots: BalanceSnapshot[],
  asOfDate: string = todayISO(),
): NetWorthPoint[] {
  const dates = new Set<string>();
  for (const tx of transactions) dates.add(tx.date);
  for (const snap of snapshots) dates.add(snap.date);
  const sortedDates = [...dates].sort();

  const sortedTx = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const stocksSnaps = snapshots
    .filter((s) => s.accountId === STOCKS_ACCOUNT_ID)
    .sort((a, b) => a.date.localeCompare(b.date));
  const k401Snaps = snapshots
    .filter((s) => s.accountId === ACCOUNT_401K_ID)
    .sort((a, b) => a.date.localeCompare(b.date));

  let txIndex = 0;
  let stocksIndex = 0;
  let k401Index = 0;
  let debitBalance = 0;
  let stocksBalance = 0;
  let k401Balance = 0;
  let pendingIncoming = 0;

  return sortedDates.map((date) => {
    while (txIndex < sortedTx.length && sortedTx[txIndex].date <= date) {
      const tx = sortedTx[txIndex];
      if (tx.amountUsd !== null) {
        if (isCountedInBalance(tx, asOfDate)) debitBalance += tx.amountUsd;
        else pendingIncoming += tx.amountUsd;
      }
      txIndex++;
    }
    while (stocksIndex < stocksSnaps.length && stocksSnaps[stocksIndex].date <= date) {
      stocksBalance = stocksSnaps[stocksIndex].balanceUsd;
      stocksIndex++;
    }
    while (k401Index < k401Snaps.length && k401Snaps[k401Index].date <= date) {
      k401Balance = k401Snaps[k401Index].balanceUsd;
      k401Index++;
    }
    return { date, netWorth: debitBalance + stocksBalance + k401Balance, debitBalance, pendingIncoming };
  });
}
