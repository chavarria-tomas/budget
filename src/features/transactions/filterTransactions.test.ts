import { describe, expect, it } from 'vitest';
import { filterTransactions, EMPTY_FILTERS, hasActiveFilters, type EnvelopeInfo } from './filterTransactions';
import type { Transaction } from './types';

function tx(overrides: Partial<Transaction> & { date: string }): Transaction {
  return {
    id: crypto.randomUUID(),
    accountId: 'account-debit',
    splits: [],
    amountOriginal: -10,
    currency: 'USD',
    amountUsd: -10,
    fxStatus: 'resolved',
    isTransfer: false,
    needsConfirmation: false,
    ...overrides,
  };
}

const envelopeInfoBySeriesId = new Map<string, EnvelopeInfo>([
  ['env-groceries', { name: 'Groceries', categoryId: 'cat-groceries' }],
  ['env-dining', { name: 'Dining', categoryId: 'cat-dining' }],
]);

describe('filterTransactions', () => {
  const transactions = [
    tx({ date: '2026-01-05', payee: 'Whole Foods', amountOriginal: -60, splits: [{ envelopeId: 'env-groceries', amountOriginal: -60, amountUsd: -60 }] }),
    tx({ date: '2026-01-15', payee: 'Chipotle', notes: 'lunch with Sam', amountOriginal: -15, splits: [{ envelopeId: 'env-dining', amountOriginal: -15, amountUsd: -15 }] }),
    tx({ date: '2026-02-01', payee: 'Employer', amountOriginal: 3000, splits: [] }),
  ];

  it('returns everything when no filters are set', () => {
    expect(filterTransactions(transactions, EMPTY_FILTERS, envelopeInfoBySeriesId)).toHaveLength(3);
  });

  it('filters by date range', () => {
    const result = filterTransactions(transactions, { ...EMPTY_FILTERS, dateFrom: '2026-01-10', dateTo: '2026-01-31' }, envelopeInfoBySeriesId);
    expect(result.map((t) => t.payee)).toEqual(['Chipotle']);
  });

  it('filters by category, resolved through the split envelope', () => {
    const result = filterTransactions(transactions, { ...EMPTY_FILTERS, categoryId: 'cat-groceries' }, envelopeInfoBySeriesId);
    expect(result.map((t) => t.payee)).toEqual(['Whole Foods']);
  });

  it('filters by amount range', () => {
    const result = filterTransactions(transactions, { ...EMPTY_FILTERS, amountMin: '-20', amountMax: '0' }, envelopeInfoBySeriesId);
    expect(result.map((t) => t.payee)).toEqual(['Chipotle']);
  });

  it('searches payee, notes, and envelope name case-insensitively', () => {
    expect(filterTransactions(transactions, { ...EMPTY_FILTERS, search: 'chipotle' }, envelopeInfoBySeriesId).map((t) => t.payee)).toEqual(['Chipotle']);
    expect(filterTransactions(transactions, { ...EMPTY_FILTERS, search: 'SAM' }, envelopeInfoBySeriesId).map((t) => t.payee)).toEqual(['Chipotle']);
    expect(filterTransactions(transactions, { ...EMPTY_FILTERS, search: 'groceries' }, envelopeInfoBySeriesId).map((t) => t.payee)).toEqual(['Whole Foods']);
  });

  it('filters by tag', () => {
    const tagged = [
      ...transactions,
      tx({ date: '2026-02-10', payee: 'Airbnb', amountOriginal: -200, tags: ['vacation'] }),
    ];
    const result = filterTransactions(tagged, { ...EMPTY_FILTERS, tag: 'vacation' }, envelopeInfoBySeriesId);
    expect(result.map((t) => t.payee)).toEqual(['Airbnb']);
  });

  it('combines multiple filters with AND semantics', () => {
    const result = filterTransactions(
      transactions,
      { ...EMPTY_FILTERS, categoryId: 'cat-dining', dateFrom: '2026-02-01' },
      envelopeInfoBySeriesId,
    );
    expect(result).toHaveLength(0);
  });
});

describe('hasActiveFilters', () => {
  it('is false for the empty state and true once anything is set', () => {
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_FILTERS, search: 'x' })).toBe(true);
  });
});
