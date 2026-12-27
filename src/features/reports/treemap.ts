import type { Transaction } from '../transactions/types';

export interface TreemapNode {
  name: string;
  value: number;
}

/** Spend-by-category totals for whatever set of transactions is passed in (already period-filtered by the caller). */
export function computeSpendingTreemap(
  transactions: Transaction[],
  categoryNameById: Map<string, string>,
): TreemapNode[] {
  const totals = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.isTransfer) continue;
    for (const split of tx.splits) {
      const spend = Math.max(0, -(split.amountUsd ?? 0));
      if (spend === 0) continue;
      totals.set(split.categoryId, (totals.get(split.categoryId) ?? 0) + spend);
    }
  }

  return [...totals.entries()]
    .map(([categoryId, value]) => ({ name: categoryNameById.get(categoryId) ?? 'Unknown', value }))
    .sort((a, b) => b.value - a.value);
}
