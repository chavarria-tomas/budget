import type { Transaction } from '../transactions/types';
import type { BalanceSnapshot } from '../accounts/types';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';

export interface NetWorthPoint {
  date: string;
  netWorth: number;
  debitBalance: number;
}

/**
 * One point per date anything happened (a transaction or a balance snapshot). Debit
 * contributes its running cumulative balance; Stocks/401k carry forward their most
 * recent snapshot (0 until the first one is recorded) rather than interpolating.
 */
export function computeNetWorthSeries(
  transactions: Transaction[],
  snapshots: BalanceSnapshot[],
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

  return sortedDates.map((date) => {
    while (txIndex < sortedTx.length && sortedTx[txIndex].date <= date) {
      const amountUsd = sortedTx[txIndex].amountUsd;
      if (amountUsd !== null) debitBalance += amountUsd;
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
    return { date, netWorth: debitBalance + stocksBalance + k401Balance, debitBalance };
  });
}
