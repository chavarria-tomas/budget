import { describe, expect, it } from 'vitest';
import { computeMonthlyTotals } from './monthlyTotals';
import type { Transaction } from '../transactions/types';

function tx(overrides: Partial<Transaction> & { date: string; amountUsd: number | null }): Transaction {
  return {
    id: crypto.randomUUID(),
    accountId: 'account-debit',
    splits: [],
    amountOriginal: overrides.amountUsd ?? 0,
    currency: 'USD',
    fxStatus: 'resolved',
    isTransfer: false,
    needsConfirmation: false,
    ...overrides,
  };
}

describe('computeMonthlyTotals', () => {
  it('buckets income and spend by month, including months with no activity', () => {
    const transactions: Transaction[] = [
      tx({ date: '2026-01-05', amountUsd: 3000 }),
      tx({ date: '2026-01-10', amountUsd: -500 }),
      tx({ date: '2026-03-01', amountUsd: -200 }),
    ];

    const result = computeMonthlyTotals(transactions, 3, '2026-03');
    expect(result.map((r) => r.period)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(result[0]).toMatchObject({ income: 3000, spend: 500 });
    expect(result[1]).toMatchObject({ income: 0, spend: 0 });
    expect(result[2]).toMatchObject({ income: 0, spend: 200 });
  });

  it('excludes transfers and pending-fx transactions', () => {
    const transactions: Transaction[] = [
      tx({ date: '2026-01-05', amountUsd: -500, isTransfer: true }),
      tx({ date: '2026-01-06', amountUsd: null }),
    ];

    const result = computeMonthlyTotals(transactions, 1, '2026-01');
    expect(result).toEqual([{ period: '2026-01', label: 'January 2026', income: 0, spend: 0 }]);
  });

  it('ignores a transaction outside the lookback window', () => {
    const transactions: Transaction[] = [tx({ date: '2025-01-01', amountUsd: -999 })];
    const result = computeMonthlyTotals(transactions, 2, '2026-01');
    expect(result.every((r) => r.spend === 0)).toBe(true);
  });
});
