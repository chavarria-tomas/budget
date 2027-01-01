import { describe, expect, it } from 'vitest';
import { computeAnnualBurnRate, computeCoastFire } from './retirement';
import type { Transaction } from '../transactions/types';

function expense(date: string, amountUsd: number, isTransfer = false): Transaction {
  return {
    id: crypto.randomUUID(),
    accountId: 'account-debit',
    date,
    splits: [],
    amountOriginal: amountUsd,
    currency: 'USD',
    amountUsd,
    fxStatus: 'resolved',
    isTransfer,
    needsConfirmation: false,
  };
}

describe('computeAnnualBurnRate', () => {
  it('annualizes spending from a full year of trailing history', () => {
    const transactions = [expense('2026-01-01', -1000), expense('2026-06-01', -1000)];
    const rate = computeAnnualBurnRate(transactions, '2027-01-01', 12);
    expect(rate).toBeGreaterThan(1900);
    expect(rate).toBeLessThan(2100);
  });

  it('extrapolates up from a short history instead of understating it', () => {
    // $500 spent in the last ~30 days only — should extrapolate to roughly $500*12, not report $500/yr
    const transactions = [expense('2026-01-01', -500)];
    const rate = computeAnnualBurnRate(transactions, '2026-01-31', 12);
    expect(rate).toBeGreaterThan(5000);
  });

  it('does not wildly overstate the burn rate from a single same-day transaction (min observation floor)', () => {
    // One $3000 expense dated "today" — naive extrapolation (1-day window * 365) would
    // claim a $1,095,000/year burn rate from a single purchase.
    const transactions = [expense('2026-01-01', -3000)];
    const rate = computeAnnualBurnRate(transactions, '2026-01-01', 12);
    expect(rate).toBeLessThan(50_000);
  });

  it('excludes transfers from the burn rate', () => {
    const transactions = [expense('2026-01-01', -200), expense('2026-01-02', -5000, true)];
    const rate = computeAnnualBurnRate(transactions, '2026-01-10', 12);
    expect(rate).toBeLessThan(10000); // would be huge if the transfer were counted
  });

  it('returns 0 with no transaction history', () => {
    expect(computeAnnualBurnRate([], '2026-01-01')).toBe(0);
  });
});

describe('computeCoastFire', () => {
  it('reports already-there when the current portfolio already covers the burn rate', () => {
    const result = computeCoastFire(1_000_000, 30_000, 0.03);
    expect(result.alreadyThere).toBe(true);
    expect(result.yearsToCoastFire).toBe(0);
  });

  it('computes years and a future date when not yet there', () => {
    const result = computeCoastFire(100_000, 30_000, 0.03, 0.07, '2026-01-01');
    expect(result.alreadyThere).toBe(false);
    expect(result.yearsToCoastFire).not.toBeNull();
    expect(result.yearsToCoastFire!).toBeGreaterThan(0);
    expect(result.coastFireDate).not.toBeNull();
    expect(result.coastFireDate! > '2026-01-01').toBe(true);
  });

  it('is unreachable with zero portfolio and no growth assumption', () => {
    const result = computeCoastFire(0, 30_000, 0.03, 0.07);
    expect(result.alreadyThere).toBe(false);
    expect(result.yearsToCoastFire).toBeNull();
    expect(result.coastFireDate).toBeNull();
  });

  it('a higher withdrawal rate requires a smaller portfolio, reaching coast-FIRE sooner', () => {
    const conservative = computeCoastFire(100_000, 30_000, 0.03, 0.07, '2026-01-01');
    const aggressive = computeCoastFire(100_000, 30_000, 0.05, 0.07, '2026-01-01');
    expect(aggressive.requiredPortfolio).toBeLessThan(conservative.requiredPortfolio);
    expect(aggressive.yearsToCoastFire!).toBeLessThan(conservative.yearsToCoastFire!);
  });
});
