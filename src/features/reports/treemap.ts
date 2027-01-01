import type { Transaction } from '../transactions/types';

export interface TreemapNode {
  name: string;
  value: number;
}

/**
 * Spend-by-category totals for whatever set of transactions is passed in
 * (already period-filtered by the caller). Splits carry an envelope's seriesId, not a
 * categoryId directly — `categoryIdBySeriesId` resolves each split's category, since
 * this report stays a category-level grouping even though budgeting moved to
 * envelopes.
 */
export function computeSpendingTreemap(
  transactions: Transaction[],
  categoryNameById: Map<string, string>,
  categoryIdBySeriesId: Map<string, string>,
): TreemapNode[] {
  const totals = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.isTransfer) continue;
    for (const split of tx.splits) {
      const spend = Math.max(0, -(split.amountUsd ?? 0));
      if (spend === 0) continue;
      const categoryId = categoryIdBySeriesId.get(split.envelopeId);
      if (!categoryId) continue;
      totals.set(categoryId, (totals.get(categoryId) ?? 0) + spend);
    }
  }

  return [...totals.entries()]
    .map(([categoryId, value]) => ({ name: categoryNameById.get(categoryId) ?? 'Unknown', value }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Spend-by-tag totals — tags live on the whole transaction (not per-split like
 * categories), so this sums the transaction's total spend once per tag it carries
 * rather than walking splits.
 */
export function computeSpendingByTag(transactions: Transaction[]): TreemapNode[] {
  const totals = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.isTransfer || !tx.tags || tx.tags.length === 0) continue;
    const spend = Math.max(0, -(tx.amountUsd ?? 0));
    if (spend === 0) continue;
    for (const tag of tx.tags) {
      totals.set(tag, (totals.get(tag) ?? 0) + spend);
    }
  }

  return [...totals.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}
