import { describe, expect, it } from 'vitest';
import { filterTransactions, EMPTY_FILTERS, hasActiveFilters } from './filterTransactions';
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

const categoryNameById = new Map([
  ['cat-groceries', 'Groceries'],
  ['cat-dining', 'Dining'],
]);

describe('filterTransactions', () => {
  const transactions = [
    tx({ date: '2026-01-05', payee: 'Whole Foods', amountOriginal: -60, splits: [{ categoryId: 'cat-groceries', amountOriginal: -60, amountUsd: -60 }] }),
    tx({ date: '2026-01-15', payee: 'Chipotle', notes: 'lunch with Sam', amountOriginal: -15, splits: [{ categoryId: 'cat-dining', amountOriginal: -15, amountUsd: -15 }] }),
    tx({ date: '2026-02-01', payee: 'Employer', amountOriginal: 3000, splits: [] }),
  ];

  it('returns everything when no filters are set', () => {
    expect(filterTransactions(transactions, EMPTY_FILTERS, categoryNameById)).toHaveLength(3);
  });

  it('filters by date range', () => {
    const result = filterTransactions(transactions, { ...EMPTY_FILTERS, dateFrom: '2026-01-10', dateTo: '2026-01-31' }, categoryNameById);
    expect(result.map((t) => t.payee)).toEqual(['Chipotle']);
  });

  it('filters by category', () => {
    const result = filterTransactions(transactions, { ...EMPTY_FILTERS, categoryId: 'cat-groceries' }, categoryNameById);
    expect(result.map((t) => t.payee)).toEqual(['Whole Foods']);
  });

  it('filters by amount range', () => {
    const result = filterTransactions(transactions, { ...EMPTY_FILTERS, amountMin: '-20', amountMax: '0' }, categoryNameById);
    expect(result.map((t) => t.payee)).toEqual(['Chipotle']);
  });

  it('searches payee, notes, and category name case-insensitively', () => {
    expect(filterTransactions(transactions, { ...EMPTY_FILTERS, search: 'chipotle' }, categoryNameById).map((t) => t.payee)).toEqual(['Chipotle']);
    expect(filterTransactions(transactions, { ...EMPTY_FILTERS, search: 'SAM' }, categoryNameById).map((t) => t.payee)).toEqual(['Chipotle']);
    expect(filterTransactions(transactions, { ...EMPTY_FILTERS, search: 'groceries' }, categoryNameById).map((t) => t.payee)).toEqual(['Whole Foods']);
  });

  it('filters by tag', () => {
    const tagged = [
      ...transactions,
      tx({ date: '2026-02-10', payee: 'Airbnb', amountOriginal: -200, tags: ['vacation'] }),
    ];
    const result = filterTransactions(tagged, { ...EMPTY_FILTERS, tag: 'vacation' }, categoryNameById);
    expect(result.map((t) => t.payee)).toEqual(['Airbnb']);
  });

  it('combines multiple filters with AND semantics', () => {
    const result = filterTransactions(
      transactions,
      { ...EMPTY_FILTERS, categoryId: 'cat-dining', dateFrom: '2026-02-01' },
      categoryNameById,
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
