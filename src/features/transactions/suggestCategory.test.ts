import { describe, expect, it } from 'vitest';
import { suggestEnvelopeForPayee } from './suggestCategory';
import type { Transaction } from './types';

function tx(date: string, payee: string, envelopeId: string): Transaction {
  return {
    id: crypto.randomUUID(),
    accountId: 'account-debit',
    date,
    payee,
    splits: [{ envelopeId, amountOriginal: -10, amountUsd: -10 }],
    amountOriginal: -10,
    currency: 'USD',
    amountUsd: -10,
    fxStatus: 'resolved',
    isTransfer: false,
    needsConfirmation: false,
  };
}

describe('suggestEnvelopeForPayee', () => {
  it('suggests the envelope from the most recent matching transaction', () => {
    const transactions = [
      tx('2026-01-01', 'Starbucks', 'env-coffee'),
      tx('2026-02-01', 'Starbucks', 'env-dining'),
    ];
    expect(suggestEnvelopeForPayee(transactions, 'Starbucks')).toBe('env-dining');
  });

  it('matches case-insensitively and trims whitespace', () => {
    const transactions = [tx('2026-01-01', 'Whole Foods', 'env-groceries')];
    expect(suggestEnvelopeForPayee(transactions, '  whole foods  ')).toBe('env-groceries');
  });

  it('returns undefined for an unknown payee', () => {
    const transactions = [tx('2026-01-01', 'Whole Foods', 'env-groceries')];
    expect(suggestEnvelopeForPayee(transactions, 'Trader Joes')).toBeUndefined();
  });

  it('returns undefined for an empty payee', () => {
    expect(suggestEnvelopeForPayee([], '   ')).toBeUndefined();
  });
});
