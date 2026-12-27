import { describe, expect, it } from 'vitest';
import { suggestCategoryForPayee } from './suggestCategory';
import type { Transaction } from './types';

function tx(date: string, payee: string, categoryId: string): Transaction {
  return {
    id: crypto.randomUUID(),
    accountId: 'account-debit',
    date,
    payee,
    splits: [{ categoryId, amountOriginal: -10, amountUsd: -10 }],
    amountOriginal: -10,
    currency: 'USD',
    amountUsd: -10,
    fxStatus: 'resolved',
    isTransfer: false,
    needsConfirmation: false,
  };
}

describe('suggestCategoryForPayee', () => {
  it('suggests the category from the most recent matching transaction', () => {
    const transactions = [
      tx('2026-01-01', 'Starbucks', 'cat-coffee'),
      tx('2026-02-01', 'Starbucks', 'cat-dining'),
    ];
    expect(suggestCategoryForPayee(transactions, 'Starbucks')).toBe('cat-dining');
  });

  it('matches case-insensitively and trims whitespace', () => {
    const transactions = [tx('2026-01-01', 'Whole Foods', 'cat-groceries')];
    expect(suggestCategoryForPayee(transactions, '  whole foods  ')).toBe('cat-groceries');
  });

  it('returns undefined for an unknown payee', () => {
    const transactions = [tx('2026-01-01', 'Whole Foods', 'cat-groceries')];
    expect(suggestCategoryForPayee(transactions, 'Trader Joes')).toBeUndefined();
  });

  it('returns undefined for an empty payee', () => {
    expect(suggestCategoryForPayee([], '   ')).toBeUndefined();
  });
});
