import { describe, expect, it } from 'vitest';
import { computeLongevityProjection, computeScenarioLongevity } from './longevity';
import type { Scenario } from './scenarios/types';

describe('computeLongevityProjection', () => {
  it('is stable across repeated calls with the same inputs (seeded, not wall-clock random)', () => {
    const a = computeLongevityProjection(1_000_000, 40_000, 0.07, 0.15, '2056-01-01', '2026-01-01');
    const b = computeLongevityProjection(1_000_000, 40_000, 0.07, 0.15, '2056-01-01', '2026-01-01');
    expect(a).toEqual(b);
  });

  it('reports a high success probability for a comfortably sustainable withdrawal', () => {
    // $2M, withdrawing $40k/yr (2%) at an assumed 7% return over 20 years — should essentially never fail.
    const result = computeLongevityProjection(2_000_000, 40_000, 0.07, 0.12, '2046-01-01', '2026-01-01');
    expect(result.successProbability).toBeGreaterThan(0.95);
    expect(result.deterministicEndingBalance).toBeGreaterThan(2_000_000);
  });

  it('reports a low success probability for an unsustainable withdrawal', () => {
    // $200k, withdrawing $100k/yr against 7% growth — runs out well before 20 years almost every time.
    const result = computeLongevityProjection(200_000, 100_000, 0.07, 0.15, '2046-01-01', '2026-01-01');
    expect(result.successProbability).toBeLessThan(0.1);
    expect(result.deterministicEndingBalance).toBe(0);
  });

  it('returns the current portfolio untouched when the target date has already passed', () => {
    const result = computeLongevityProjection(500_000, 40_000, 0.07, 0.15, '2020-01-01', '2026-01-01');
    expect(result.yearsRemaining).toBe(0);
    expect(result.deterministicEndingBalance).toBe(500_000);
    expect(result.successProbability).toBe(1);
  });

  it('treats a zero or negative starting portfolio as an immediate failure', () => {
    const result = computeLongevityProjection(0, 40_000, 0.07, 0.15, '2046-01-01', '2026-01-01');
    expect(result.successProbability).toBe(0);
    expect(result.deterministicEndingBalance).toBe(0);
    expect(result.withdrawalRate).toBe(0);
  });

  it('reports the withdrawal rate as annual burn over current portfolio', () => {
    const result = computeLongevityProjection(2_000_000, 80_000, 0.07, 0.15, '2046-01-01', '2026-01-01');
    expect(result.withdrawalRate).toBeCloseTo(0.04);
  });
});

describe('computeScenarioLongevity', () => {
  const baseScenario: Scenario = { id: 's1', name: 'Baseline' };

  it('falls back to every page default when the scenario overrides nothing', () => {
    const result = computeScenarioLongevity(
      baseScenario,
      2_000_000,
      40_000,
      '2046-01-01',
      0.07,
      0.15,
      '2026-01-01',
    );
    expect(result.resolvedAnnualSpend).toBe(40_000);
    expect(result.resolvedEndDate).toBe('2046-01-01');
    expect(result.resolvedAssumedAnnualReturn).toBe(0.07);
    expect(result.resolvedReturnVolatility).toBe(0.15);
    expect(result.projection).not.toBeNull();
  });

  it('overrides only the fields the scenario sets', () => {
    const scenario: Scenario = { ...baseScenario, annualSpend: 60_000, endDate: '2056-01-01' };
    const result = computeScenarioLongevity(scenario, 2_000_000, 40_000, '2046-01-01', 0.07, 0.15, '2026-01-01');
    expect(result.resolvedAnnualSpend).toBe(60_000);
    expect(result.resolvedEndDate).toBe('2056-01-01');
    // Untouched fields still fall back to the page defaults.
    expect(result.resolvedAssumedAnnualReturn).toBe(0.07);
    expect(result.resolvedReturnVolatility).toBe(0.15);
  });

  it('returns a null projection when neither the scenario nor the page has an end date', () => {
    const result = computeScenarioLongevity(baseScenario, 2_000_000, 40_000, undefined, 0.07, 0.15, '2026-01-01');
    expect(result.resolvedEndDate).toBe('');
    expect(result.projection).toBeNull();
  });

  it('a scenario end date is used even when the page has none', () => {
    const scenario: Scenario = { ...baseScenario, endDate: '2046-01-01' };
    const result = computeScenarioLongevity(scenario, 2_000_000, 40_000, undefined, 0.07, 0.15, '2026-01-01');
    expect(result.resolvedEndDate).toBe('2046-01-01');
    expect(result.projection).not.toBeNull();
  });
});
