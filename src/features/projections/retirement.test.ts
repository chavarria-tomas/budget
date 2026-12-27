import { describe, expect, it } from 'vitest';
import {
  withdrawalRateFor,
  computeAnnualBurnRate,
  computeCoastFire,
  computeScenarioProjection,
} from './retirement';
import type { Transaction } from '../transactions/types';
import type { Scenario } from './scenarios/types';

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

describe('withdrawalRateFor', () => {
  it('returns the fixed rate for preserve-capital and spend-down', () => {
    expect(withdrawalRateFor({ withdrawalStrategy: 'preserve-capital' })).toBe(0.03);
    expect(withdrawalRateFor({ withdrawalStrategy: 'spend-down' })).toBe(0.05);
  });

  it('uses the custom rate when provided, and a sane default otherwise', () => {
    expect(withdrawalRateFor({ withdrawalStrategy: 'custom', customWithdrawalRate: 0.045 })).toBe(0.045);
    expect(withdrawalRateFor({ withdrawalStrategy: 'custom' })).toBe(0.04);
  });
});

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

describe('computeScenarioProjection', () => {
  const baseScenario: Scenario = {
    id: 's1',
    name: 'Retire at 65',
    withdrawalStrategy: 'preserve-capital',
  };

  it('uses the current portfolio unchanged when no retirement date is set', () => {
    const result = computeScenarioProjection(baseScenario, 500_000, 20_000, 0.07, '2026-01-01');
    expect(result.projectedPortfolio).toBe(500_000);
    expect(result.annualWithdrawal).toBeCloseTo(15_000); // 3% of 500k
    expect(result.surplus).toBeCloseTo(-5_000);
  });

  it('grows the portfolio to a future retirement date at the assumed return', () => {
    const scenario: Scenario = { ...baseScenario, retirementDate: '2036-01-01' };
    const result = computeScenarioProjection(scenario, 500_000, 20_000, 0.07, '2026-01-01');
    expect(result.projectedPortfolio).toBeGreaterThan(500_000 * Math.pow(1.07, 9));
    expect(result.projectedPortfolio).toBeLessThan(500_000 * Math.pow(1.07, 11));
  });

  it('a later retirement date yields a larger surplus (more time to grow), all else equal', () => {
    const retireSooner: Scenario = { ...baseScenario, id: 'a', retirementDate: '2030-01-01' };
    const retireLater: Scenario = { ...baseScenario, id: 'b', retirementDate: '2035-01-01' };
    const sooner = computeScenarioProjection(retireSooner, 500_000, 20_000, 0.07, '2026-01-01');
    const later = computeScenarioProjection(retireLater, 500_000, 20_000, 0.07, '2026-01-01');
    expect(later.surplus).toBeGreaterThan(sooner.surplus);
  });
});
