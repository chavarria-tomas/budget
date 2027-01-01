import { describe, expect, it } from 'vitest';
import { computeBurndown } from './burndown';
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

describe('computeBurndown', () => {
  it('produces one point per day, with the ideal line going from the target to 0', () => {
    const result = computeBurndown([], 300, '2026-01-01', '2026-01-10', '2026-01-10');
    expect(result.series).toHaveLength(10);
    expect(result.series[0]).toMatchObject({ date: '2026-01-01', idealRemaining: 300 });
    expect(result.series.at(-1)).toMatchObject({ date: '2026-01-10', idealRemaining: 0 });
  });

  it('stops tracking actuals after asOfDate (no future data)', () => {
    const result = computeBurndown([], 100, '2026-01-01', '2026-01-10', '2026-01-05');
    const byDate = new Map(result.series.map((p) => [p.date, p]));
    expect(byDate.get('2026-01-05')?.actualRemaining).toBe(100);
    expect(byDate.get('2026-01-06')?.actualRemaining).toBeNull();
  });

  it('is not over pace when spending exactly matches the ideal line', () => {
    // Jan 1 -> Jan 11 is 10 day-intervals, $100 target -> $10/interval ideal. Spending
    // $10 on each of days 2-6 (5 intervals elapsed by day 6) lands exactly on the line.
    const transactions = Array.from({ length: 5 }, (_, i) =>
      tx({ date: `2026-01-0${i + 2}`, amountUsd: -10 }),
    );
    const result = computeBurndown(transactions, 100, '2026-01-01', '2026-01-11', '2026-01-06');
    expect(result.isOverPace).toBe(false);
  });

  it('flags isOverPace when spending faster than the ideal line', () => {
    const transactions = [tx({ date: '2026-01-01', amountUsd: -80 })]; // most of the budget on day 1
    const result = computeBurndown(transactions, 100, '2026-01-01', '2026-01-10', '2026-01-02');
    expect(result.isOverPace).toBe(true);
  });

  it('is not over pace from a small, well-under-average spend on day one of the period', () => {
    // Reported bug: $38 spent on the very first day of a 31-day, $5,767 month was
    // flagged "over pace" even though the even daily allowance is ~$186 — comparing
    // cumulative spend (which already includes all of day one) against the ideal
    // line's start-of-day-one value (which assumes nothing spent yet) made any
    // nonzero spend on day one look like overspending.
    const transactions = [tx({ date: '2027-01-01', amountUsd: -38 })];
    const result = computeBurndown(transactions, 5767, '2027-01-01', '2027-01-31', '2027-01-01');
    expect(result.isOverPace).toBe(false);
  });

  it('is not over pace when day-one spending lands exactly on the even daily allowance', () => {
    // $10/day target over a 10-day (11 calendar-day) period -> day one's allowance is
    // target/numPoints = 100/11 ≈ 9.09, so spending less than that on day one only
    // should not trip isOverPace.
    const transactions = [tx({ date: '2026-01-01', amountUsd: -9 })];
    const result = computeBurndown(transactions, 100, '2026-01-01', '2026-01-11', '2026-01-01');
    expect(result.isOverPace).toBe(false);
  });

  it('is over pace when day-one spending exceeds the even daily allowance', () => {
    const transactions = [tx({ date: '2026-01-01', amountUsd: -50 })];
    const result = computeBurndown(transactions, 100, '2026-01-01', '2026-01-11', '2026-01-01');
    expect(result.isOverPace).toBe(true);
  });

  it('excludes transfers and income from spend', () => {
    const transactions = [
      tx({ date: '2026-01-01', amountUsd: -1000, isTransfer: true }),
      tx({ date: '2026-01-01', amountUsd: 500 }), // income
    ];
    const result = computeBurndown(transactions, 100, '2026-01-01', '2026-01-10', '2026-01-01');
    expect(result.series[0].actualRemaining).toBe(100); // untouched
  });

  it('projects the full-period total from the current daily average', () => {
    // $20/day average over 5 elapsed days, 10-day period -> projects to $200
    const transactions = Array.from({ length: 5 }, (_, i) =>
      tx({ date: `2026-01-0${i + 1}`, amountUsd: -20 }),
    );
    const result = computeBurndown(transactions, 100, '2026-01-01', '2026-01-10', '2026-01-05');
    expect(result.projectedTotal).toBeCloseTo(200, 0);
  });
});
