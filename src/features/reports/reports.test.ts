import { describe, expect, it } from 'vitest';
import { computeNetWorthSeries, isCountedInBalance } from './netWorth';
import { computeSpendingTreemap, computeSpendingByTag, computeSpendingByPayee, computeSpendingByEnvelope } from './treemap';
import { computeCategoryFlowSankey } from './sankey';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';
import type { Transaction } from '../transactions/types';
import type { BalanceSnapshot } from '../accounts/types';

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

describe('computeNetWorthSeries', () => {
  it('accumulates debit balance and carries forward the latest snapshot per account', () => {
    const transactions = [
      tx({ date: '2026-01-05', amountUsd: 1000 }),
      tx({ date: '2026-01-10', amountUsd: -200 }),
    ];
    const snapshots: BalanceSnapshot[] = [
      { id: '1', accountId: STOCKS_ACCOUNT_ID, date: '2026-01-07', balanceUsd: 5000 },
      { id: '2', accountId: ACCOUNT_401K_ID, date: '2026-01-12', balanceUsd: 20000 },
    ];

    const series = computeNetWorthSeries(transactions, snapshots);
    const dates = series.map((p) => p.date);
    expect(dates).toEqual(['2026-01-05', '2026-01-07', '2026-01-10', '2026-01-12']);

    expect(series.find((p) => p.date === '2026-01-05')?.netWorth).toBe(1000); // debit only, no snapshots yet
    expect(series.find((p) => p.date === '2026-01-07')?.netWorth).toBe(1000 + 5000); // stocks snapshot lands
    expect(series.find((p) => p.date === '2026-01-10')?.netWorth).toBe(800 + 5000); // debit drops, stocks carried forward
    expect(series.find((p) => p.date === '2026-01-12')?.netWorth).toBe(800 + 5000 + 20000);

    // debitBalance tracks only the Debit account, unaffected by Stocks/401k snapshots
    expect(series.find((p) => p.date === '2026-01-07')?.debitBalance).toBe(1000);
    expect(series.find((p) => p.date === '2026-01-12')?.debitBalance).toBe(800);
  });

  it('ignores pending-fx transactions (null amountUsd) in the debit running balance', () => {
    const transactions = [
      tx({ date: '2026-01-01', amountUsd: 100 }),
      tx({ date: '2026-01-02', amountUsd: null }),
    ];
    const series = computeNetWorthSeries(transactions, []);
    expect(series.find((p) => p.date === '2026-01-02')?.netWorth).toBe(100);
  });

  it('returns an empty series when there is no data', () => {
    expect(computeNetWorthSeries([], [])).toEqual([]);
  });

  it('defers a future-dated money-in transaction out of the balance, into pendingIncoming', () => {
    const transactions = [
      tx({ date: '2026-01-01', amountUsd: 500 }),
      tx({ date: '2026-06-01', amountUsd: 300 }), // future relative to asOfDate below
    ];
    const series = computeNetWorthSeries(transactions, [], '2026-02-01');

    const lastPoint = series.at(-1)!;
    expect(lastPoint.debitBalance).toBe(500); // the future money-in isn't counted yet
    expect(lastPoint.pendingIncoming).toBe(300);
    expect(lastPoint.netWorth).toBe(500); // net worth also excludes it
  });

  it('does NOT defer a future-dated expense — only future money-in is deferred', () => {
    const transactions = [
      tx({ date: '2026-01-01', amountUsd: 500 }),
      tx({ date: '2026-06-01', amountUsd: -100 }), // future expense, counts immediately
    ];
    const series = computeNetWorthSeries(transactions, [], '2026-02-01');

    const lastPoint = series.at(-1)!;
    expect(lastPoint.debitBalance).toBe(400);
    expect(lastPoint.pendingIncoming).toBe(0);
  });
});

describe('isCountedInBalance', () => {
  it('excludes only future-dated positive amounts', () => {
    expect(isCountedInBalance({ date: '2026-06-01', amountUsd: 100 }, '2026-01-01')).toBe(false);
    expect(isCountedInBalance({ date: '2026-06-01', amountUsd: -100 }, '2026-01-01')).toBe(true);
    expect(isCountedInBalance({ date: '2025-01-01', amountUsd: 100 }, '2026-01-01')).toBe(true);
    expect(isCountedInBalance({ date: '2026-01-01', amountUsd: 100 }, '2026-01-01')).toBe(true); // same day counts
  });

  it('excludes pending-fx (null amountUsd) transactions entirely', () => {
    expect(isCountedInBalance({ date: '2025-01-01', amountUsd: null }, '2026-01-01')).toBe(false);
  });
});

describe('computeSpendingTreemap', () => {
  it('sums spend per category and excludes income and transfers', () => {
    const categoryNameById = new Map([
      ['cat-a', 'Groceries'],
      ['cat-b', 'Dining'],
    ]);
    const categoryIdBySeriesId = new Map([
      ['env-a', 'cat-a'],
      ['env-b', 'cat-b'],
    ]);
    const transactions: Transaction[] = [
      tx({
        date: '2026-01-01',
        amountUsd: -60,
        splits: [{ envelopeId: 'env-a', amountOriginal: -60, amountUsd: -60 }],
      }),
      tx({
        date: '2026-01-02',
        amountUsd: -20,
        splits: [{ envelopeId: 'env-b', amountOriginal: -20, amountUsd: -20 }],
      }),
      tx({ date: '2026-01-03', amountUsd: 2000, splits: [] }), // income, ignored
      tx({
        date: '2026-01-04',
        amountUsd: -500,
        isTransfer: true,
        transferAccountId: STOCKS_ACCOUNT_ID,
        splits: [{ envelopeId: 'env-a', amountOriginal: -500, amountUsd: -500 }],
      }), // transfer, ignored even though it has a split
    ];

    const result = computeSpendingTreemap(transactions, categoryNameById, categoryIdBySeriesId);
    expect(result).toEqual([
      { name: 'Groceries', value: 60 },
      { name: 'Dining', value: 20 },
    ]);
  });
});

describe('computeSpendingByTag', () => {
  it('sums spend per tag, once per tag on a multi-tagged transaction', () => {
    const transactions: Transaction[] = [
      tx({ date: '2026-01-01', amountUsd: -200, tags: ['vacation', 'japan'] }),
      tx({ date: '2026-01-02', amountUsd: -50, tags: ['vacation'] }),
      tx({ date: '2026-01-03', amountUsd: -30, tags: [] }), // untagged, ignored
      tx({ date: '2026-01-04', amountUsd: 1000, tags: ['vacation'] }), // income, ignored
      tx({ date: '2026-01-05', amountUsd: -40, isTransfer: true, tags: ['vacation'] }), // transfer, ignored
    ];

    const result = computeSpendingByTag(transactions);
    expect(result).toEqual([
      { name: 'vacation', value: 250 },
      { name: 'japan', value: 200 },
    ]);
  });

  it('returns an empty array when nothing is tagged', () => {
    expect(computeSpendingByTag([tx({ date: '2026-01-01', amountUsd: -10 })])).toEqual([]);
  });
});

describe('computeSpendingByPayee', () => {
  it('sums spend per payee and excludes income and transfers', () => {
    const transactions: Transaction[] = [
      tx({ date: '2026-01-01', amountUsd: -60, payee: 'Grocery Store' }),
      tx({ date: '2026-01-02', amountUsd: -15, payee: 'Grocery Store' }),
      tx({ date: '2026-01-03', amountUsd: -20, payee: 'Cafe' }),
      tx({ date: '2026-01-04', amountUsd: -10 }), // no payee
      tx({ date: '2026-01-05', amountUsd: 2000, payee: 'Employer' }), // income, ignored
      tx({ date: '2026-01-06', amountUsd: -40, isTransfer: true, payee: 'Cafe' }), // transfer, ignored
    ];

    expect(computeSpendingByPayee(transactions)).toEqual([
      { name: 'Grocery Store', value: 75 },
      { name: 'Cafe', value: 20 },
      { name: 'No payee', value: 10 },
    ]);
  });
});

describe('computeSpendingByEnvelope', () => {
  it('sums spend per envelope (not collapsed up to category) and excludes income and transfers', () => {
    const envelopeNameBySeriesId = new Map([
      ['env-rent', 'Rent'],
      ['env-utilities', 'Utilities'],
    ]);
    const transactions: Transaction[] = [
      tx({
        date: '2026-01-01',
        amountUsd: -1500,
        splits: [{ envelopeId: 'env-rent', amountOriginal: -1500, amountUsd: -1500 }],
      }),
      tx({
        date: '2026-01-02',
        amountUsd: -80,
        splits: [{ envelopeId: 'env-utilities', amountOriginal: -80, amountUsd: -80 }],
      }),
      tx({ date: '2026-01-03', amountUsd: 3000, splits: [] }), // income, ignored
      tx({
        date: '2026-01-04',
        amountUsd: -500,
        isTransfer: true,
        splits: [{ envelopeId: 'env-rent', amountOriginal: -500, amountUsd: -500 }],
      }), // transfer, ignored
    ];

    expect(computeSpendingByEnvelope(transactions, envelopeNameBySeriesId)).toEqual([
      { name: 'Rent', value: 1500 },
      { name: 'Utilities', value: 80 },
    ]);
  });
});

describe('computeCategoryFlowSankey', () => {
  it('builds Income -> Debit -> category links', () => {
    const categoryNameById = new Map([['cat-a', 'Groceries']]);
    const categoryIdBySeriesId = new Map([['env-a', 'cat-a']]);
    const transactions: Transaction[] = [
      tx({ date: '2026-01-01', amountUsd: 3000, splits: [] }),
      tx({
        date: '2026-01-02',
        amountUsd: -200,
        splits: [{ envelopeId: 'env-a', amountOriginal: -200, amountUsd: -200 }],
      }),
    ];

    const result = computeCategoryFlowSankey(transactions, categoryNameById, new Map(), categoryIdBySeriesId);
    expect(result.links).toContainEqual({ source: 'Income', target: 'Debit', value: 3000 });
    expect(result.links).toContainEqual({ source: 'Debit', target: 'Groceries', value: 200 });
    expect(result.nodes.map((n) => n.id).sort()).toEqual(['Debit', 'Groceries', 'Income'].sort());
  });

  it('folds categories past the top 5 into "Other"', () => {
    const categoryNameById = new Map(
      Array.from({ length: 7 }, (_, i) => [`cat-${i}`, `Category ${i}`] as const),
    );
    const categoryIdBySeriesId = new Map(Array.from({ length: 7 }, (_, i) => [`env-${i}`, `cat-${i}`] as const));
    const transactions: Transaction[] = Array.from({ length: 7 }, (_, i) =>
      tx({
        date: '2026-01-01',
        amountUsd: -(100 - i), // descending so fold order is deterministic
        splits: [{ envelopeId: `env-${i}`, amountOriginal: -(100 - i), amountUsd: -(100 - i) }],
      }),
    );

    const result = computeCategoryFlowSankey(transactions, categoryNameById, new Map(), categoryIdBySeriesId);
    const targets = result.links.map((l) => l.target);
    expect(targets).toContain('Other');
    expect(targets.filter((t) => t !== 'Other' && t !== 'Debit').length).toBeLessThanOrEqual(5);
    const otherLink = result.links.find((l) => l.target === 'Other');
    expect(otherLink?.value).toBe(100 - 5 + (100 - 6)); // the two smallest, folded together
  });

  it('nets a transfer account to a single directional link, never both directions at once', () => {
    const transactions: Transaction[] = [
      tx({ date: '2026-01-01', amountUsd: -1000, isTransfer: true, transferAccountId: STOCKS_ACCOUNT_ID, splits: [] }),
      tx({ date: '2026-01-15', amountUsd: 300, isTransfer: true, transferAccountId: STOCKS_ACCOUNT_ID, splits: [] }),
    ];
    const accountNameById = new Map([[STOCKS_ACCOUNT_ID, 'Stocks']]);

    const result = computeCategoryFlowSankey(transactions, new Map(), accountNameById, new Map());
    expect(result.links).toEqual([{ source: 'Debit', target: 'Stocks', value: 700 }]);
  });

  it('returns no links when there is no data', () => {
    expect(computeCategoryFlowSankey([], new Map(), new Map(), new Map())).toEqual({ nodes: [], links: [] });
  });
});
