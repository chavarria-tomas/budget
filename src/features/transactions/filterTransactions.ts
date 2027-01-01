import type { Transaction } from './types';

export interface TransactionFilterState {
  search: string;
  categoryId: string; // '' = all categories
  tag: string; // '' = all tags
  dateFrom: string;
  dateTo: string;
  amountMin: string;
  amountMax: string;
}

export const EMPTY_FILTERS: TransactionFilterState = {
  search: '',
  categoryId: '',
  tag: '',
  dateFrom: '',
  dateTo: '',
  amountMin: '',
  amountMax: '',
};

export function hasActiveFilters(filters: TransactionFilterState): boolean {
  return Object.values(filters).some((v) => v !== '');
}

/**
 * Keyed by envelope seriesId (a split's `envelopeId`) — splits no longer carry a
 * categoryId directly, so the category filter resolves through this.
 */
export interface EnvelopeInfo {
  name: string;
  categoryId: string;
}

export function filterTransactions(
  transactions: Transaction[],
  filters: TransactionFilterState,
  envelopeInfoBySeriesId: Map<string, EnvelopeInfo>,
): Transaction[] {
  const search = filters.search.trim().toLowerCase();
  const min = filters.amountMin !== '' ? Number(filters.amountMin) : undefined;
  const max = filters.amountMax !== '' ? Number(filters.amountMax) : undefined;

  return transactions.filter((tx) => {
    if (filters.dateFrom && tx.date < filters.dateFrom) return false;
    if (filters.dateTo && tx.date > filters.dateTo) return false;
    if (
      filters.categoryId &&
      !tx.splits.some((s) => envelopeInfoBySeriesId.get(s.envelopeId)?.categoryId === filters.categoryId)
    )
      return false;
    if (filters.tag && !tx.tags?.includes(filters.tag)) return false;
    if (min !== undefined && tx.amountOriginal < min) return false;
    if (max !== undefined && tx.amountOriginal > max) return false;

    if (search) {
      const envelopeNames = tx.splits
        .map((s) => envelopeInfoBySeriesId.get(s.envelopeId)?.name ?? '')
        .join(' ');
      const haystack = `${tx.payee ?? ''} ${tx.notes ?? ''} ${envelopeNames}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });
}
