import { describe, expect, it } from 'vitest';
import { computeSpendingVsBudget } from './budgetVsActual';
import type { Envelope } from '../envelopes/types';
import type { Transaction } from '../transactions/types';

function envelope(seriesId: string, name: string, period: string, budgeted: number): Envelope {
  return { id: `${seriesId}-${period}`, seriesId, name, categoryId: 'cat-1', period, budgeted };
}

function expense(period: string, amountUsd: number, envelopeId: string): Transaction {
  return {
    id: crypto.randomUUID(),
    accountId: 'account-debit',
    date: `${period}-15`,
    splits: [{ envelopeId, amountOriginal: amountUsd, amountUsd }],
    amountOriginal: amountUsd,
    currency: 'USD',
    amountUsd,
    fxStatus: 'resolved',
    isTransfer: false,
    needsConfirmation: false,
  };
}

describe('computeSpendingVsBudget', () => {
  it('pairs budgeted and spent per envelope series for a single period', () => {
    const envelopes = [envelope('series-rent', 'Rent', '2026-01', 1500), envelope('series-groceries', 'Groceries', '2026-01', 500)];
    const transactions = [expense('2026-01', -1500, 'series-rent'), expense('2026-01', -120, 'series-groceries')];

    const result = computeSpendingVsBudget(envelopes, transactions);
    expect(result).toEqual([
      { name: 'Rent', budgeted: 1500, spent: 1500 },
      { name: 'Groceries', budgeted: 500, spent: 120 },
    ]);
  });

  it('sums budgeted and spent across multiple periods of the same series', () => {
    const envelopes = [envelope('series-groceries', 'Groceries', '2026-01', 500), envelope('series-groceries', 'Groceries', '2026-02', 500)];
    const transactions = [expense('2026-01', -400, 'series-groceries'), expense('2026-02', -300, 'series-groceries')];

    const result = computeSpendingVsBudget(envelopes, transactions);
    expect(result).toEqual([{ name: 'Groceries', budgeted: 1000, spent: 700 }]);
  });

  it('ignores a transaction outside any of the given envelope rows\' periods', () => {
    const envelopes = [envelope('series-groceries', 'Groceries', '2026-01', 500)];
    const transactions = [expense('2026-01', -400, 'series-groceries'), expense('2026-02', -999, 'series-groceries')];

    const result = computeSpendingVsBudget(envelopes, transactions);
    expect(result).toEqual([{ name: 'Groceries', budgeted: 500, spent: 400 }]);
  });

  it('does not let a "money in" split reduce or negate spend', () => {
    // Reported bug: a paycheck or refund (positive amountUsd) assigned to an envelope
    // netted against that envelope's expenses, producing negative "spend" in this
    // chart — money in isn't spending, gross or otherwise.
    const envelopes = [envelope('series-groceries', 'Groceries', '2026-01', 500)];
    const transactions = [
      expense('2026-01', -100, 'series-groceries'),
      expense('2026-01', 1000, 'series-groceries'), // money in, e.g. a refund or paycheck
    ];

    const result = computeSpendingVsBudget(envelopes, transactions);
    expect(result).toEqual([{ name: 'Groceries', budgeted: 500, spent: 100 }]);
  });

  it('folds everything past the top 8 rows (by spend) into "Other"', () => {
    const envelopes = Array.from({ length: 10 }, (_, i) => envelope(`series-${i}`, `Envelope ${i}`, '2026-01', 100));
    const transactions = envelopes.map((e, i) => expense('2026-01', -(100 - i), e.seriesId));

    const result = computeSpendingVsBudget(envelopes, transactions);
    expect(result).toHaveLength(9); // top 8 + one "Other" row
    expect(result[8]).toEqual({ name: 'Other', budgeted: 200, spent: 183 }); // envelopes 8 and 9: spend 92 + 91
  });
});
