import { describe, expect, it } from 'vitest';
import { computeSeriesEnvelopes, computeEnvelopesForPeriod } from './rollover';
import type { Envelope } from './types';
import type { Transaction } from '../transactions/types';

const CATEGORY = 'cat-groceries';
const SERIES = 'series-groceries';

function envelope(period: string, budgeted: number, savingsTarget?: Envelope['savingsTarget']): Envelope {
  return { id: `env-${period}`, seriesId: SERIES, name: 'Groceries', categoryId: CATEGORY, period, budgeted, savingsTarget };
}

function expense(period: string, amountUsd: number, envelopeId: string = SERIES): Transaction {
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

describe('computeSeriesEnvelopes', () => {
  it('computes spent and remaining for a single period with no rollover history', () => {
    const [result] = computeSeriesEnvelopes([envelope('2026-01', 500)], [expense('2026-01', -120)]);
    expect(result.spent).toBe(120);
    expect(result.rolloverIn).toBe(0);
    expect(result.remaining).toBe(380);
  });

  it('carries a positive remaining forward as next period\'s rolloverIn', () => {
    const envelopes = [envelope('2026-01', 500), envelope('2026-02', 500)];
    const transactions = [expense('2026-01', -100), expense('2026-02', -200)];
    const [jan, feb] = computeSeriesEnvelopes(envelopes, transactions);

    expect(jan.remaining).toBe(400);
    expect(feb.rolloverIn).toBe(400);
    expect(feb.remaining).toBe(700); // 500 budgeted + 400 rollover - 200 spent
  });

  it('carries overspend forward as negative rolloverIn (debt)', () => {
    const envelopes = [envelope('2026-01', 200), envelope('2026-02', 200)];
    const transactions = [expense('2026-01', -350), expense('2026-02', -50)];
    const [jan, feb] = computeSeriesEnvelopes(envelopes, transactions);

    expect(jan.remaining).toBe(-150);
    expect(feb.rolloverIn).toBe(-150);
    expect(feb.remaining).toBe(0); // 200 budgeted - 150 debt - 50 spent
  });

  it('chains rollover across three or more periods', () => {
    const envelopes = ['2026-01', '2026-02', '2026-03'].map((p) => envelope(p, 100));
    const transactions = [expense('2026-01', -50), expense('2026-02', -200), expense('2026-03', -10)];
    const [, , mar] = computeSeriesEnvelopes(envelopes, transactions);

    // Jan: 100 - 50 = 50 remaining. Feb: 100 + 50 - 200 = -50. Mar: 100 - 50 - 10 = 40.
    expect(mar.rolloverIn).toBe(-50);
    expect(mar.remaining).toBe(40);
  });

  it('excludes transfers from spent', () => {
    const transfer: Transaction = {
      ...expense('2026-01', -1000),
      isTransfer: true,
      transferAccountId: 'account-stocks',
    };
    const [result] = computeSeriesEnvelopes([envelope('2026-01', 500)], [transfer]);
    expect(result.spent).toBe(0);
    expect(result.remaining).toBe(500);
  });

  it('ignores splits from transactions in other periods or other envelopes', () => {
    const otherEnvelope: Transaction = { ...expense('2026-01', -80), splits: [{ envelopeId: 'other-series', amountOriginal: -80, amountUsd: -80 }] };
    const otherPeriod = expense('2026-02', -60);
    const [result] = computeSeriesEnvelopes([envelope('2026-01', 500)], [otherEnvelope, otherPeriod]);
    expect(result.spent).toBe(0);
  });

  it('resets a yearly-recurring goal\'s rollover to 0 at the year boundary', () => {
    const yearly: Envelope['savingsTarget'] = { amount: 1200, recurs: 'yearly' };
    const envelopes = [
      envelope('2026-11', 100, yearly),
      envelope('2026-12', 100, yearly),
      envelope('2027-01', 100, yearly),
    ];
    const transactions = [expense('2026-11', -20), expense('2026-12', -10)];
    const [, dec, jan] = computeSeriesEnvelopes(envelopes, transactions);

    expect(dec.remaining).toBe(170); // 80 rollover-in + 100 budgeted - 10 spent, still within 2026
    expect(jan.rolloverIn).toBe(0); // new year — does NOT carry forward despite dec.remaining being 170
    expect(jan.remaining).toBe(100);
  });

  it('does NOT reset a regular (non-yearly) envelope at the year boundary', () => {
    const envelopes = [envelope('2026-12', 100), envelope('2027-01', 100)];
    const [dec, jan] = computeSeriesEnvelopes(envelopes, [expense('2026-12', -40)]);

    expect(dec.remaining).toBe(60);
    expect(jan.rolloverIn).toBe(60); // ordinary envelopes keep carrying forward across years
  });
});

describe('computeEnvelopesForPeriod', () => {
  it('returns envelopes across every series, filtered to the given period', () => {
    const otherSeriesEnvelope: Envelope = {
      id: 'env-other',
      seriesId: 'series-other',
      name: 'Other',
      categoryId: 'cat-other',
      period: '2026-01',
      budgeted: 50,
    };
    const envelopes = [envelope('2026-01', 500), envelope('2026-02', 500), otherSeriesEnvelope];
    const result = computeEnvelopesForPeriod(envelopes, [], '2026-01');
    expect(result.map((c) => c.envelope.id).sort()).toEqual(['env-2026-01', 'env-other'].sort());
  });
});
