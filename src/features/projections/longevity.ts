import { todayISO } from '../../core/period';
import { yearsBetween, addYears } from './dateMath';
import type { Scenario } from './scenarios/types';

// Deterministic PRNG (mulberry32) rather than Math.random — keeps the Monte Carlo
// result stable across re-renders of the same inputs (no flicker as the user types
// elsewhere on the page) and makes this testable without mocking randomness.
function mulberry32(seed: number): () => number {
  let a = seed;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomNormal(rand: () => number, mean: number, stdev: number): number {
  // Box-Muller transform. u1 is floored away from 0 since log(0) is -Infinity.
  const u1 = Math.max(rand(), 1e-9);
  const u2 = rand();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + stdev * z;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** Runs one year-by-year path forward, withdrawing `annualBurnRate` at the end of each year. Once a path hits 0 it's treated as fully depleted (no further negative net worth). */
function runPath(
  currentPortfolio: number,
  annualBurnRate: number,
  wholeYears: number,
  fractionalYear: number,
  nextReturn: () => number,
): { endingBalance: number; depleted: boolean; depletedAtYear: number | null } {
  let balance = currentPortfolio;
  let depleted = false;
  let depletedAtYear: number | null = null;
  for (let year = 0; year < wholeYears; year++) {
    balance = balance * (1 + nextReturn()) - annualBurnRate;
    if (balance <= 0) {
      balance = 0;
      depleted = true;
      depletedAtYear = year + 1;
      break;
    }
  }
  if (!depleted && fractionalYear > 0) {
    balance = balance * (1 + nextReturn()) ** fractionalYear - annualBurnRate * fractionalYear;
    if (balance <= 0) {
      balance = 0;
      depleted = true;
      depletedAtYear = wholeYears + fractionalYear;
    }
  }
  return { endingBalance: balance, depleted, depletedAtYear };
}

export interface LongevityResult {
  yearsRemaining: number;
  /** Simple fixed-return projection (no variance) — what you'd land on if returns were exactly the assumed average every year. */
  deterministicEndingBalance: number;
  /** Fraction (0–1) of simulated return paths that never ran out of money before the estimated date. */
  successProbability: number;
  /** Median ending balance across all simulated paths (depleted paths count as 0). */
  medianEndingBalance: number;
  /** Annual burn rate as a fraction of the current portfolio — the single biggest lever on successProbability over long horizons. 0 when there's no portfolio to draw against. */
  withdrawalRate: number;
  /** Average number of years-from-now among the simulated paths that ran dry before the end date. null when none failed (including a 100% success run). */
  averageFailureYear: number | null;
  /** averageFailureYear expressed as a calendar date. null when none failed. */
  averageFailureDate: string | null;
}

const DEFAULT_TRIALS = 1000;
// Fixed seed, not time-based — the result should only change when an input does.
const DEFAULT_SEED = 1_234_567;

/**
 * Projects portfolio longevity out to an estimated date: a deterministic estimate at
 * the assumed fixed return, plus a Monte Carlo pass (same mean return, with a
 * volatility spread) estimating the odds of not running out of money by then.
 */
export function computeLongevityProjection(
  currentPortfolio: number,
  annualBurnRate: number,
  assumedAnnualReturn: number,
  returnVolatility: number,
  targetDate: string,
  asOfDate: string = todayISO(),
  trials: number = DEFAULT_TRIALS,
  randomFn: () => number = mulberry32(DEFAULT_SEED),
): LongevityResult {
  const yearsRemaining = Math.max(0, yearsBetween(asOfDate, targetDate));
  const wholeYears = Math.floor(yearsRemaining);
  const fractionalYear = yearsRemaining - wholeYears;
  const withdrawalRate = currentPortfolio > 0 ? annualBurnRate / currentPortfolio : 0;

  if (yearsRemaining === 0 || currentPortfolio <= 0) {
    // currentPortfolio <= 0 is already-depleted (day-zero failure); yearsRemaining ===
    // 0 with money left is a trivial, already-arrived success — neither runs a
    // simulation, so there's no spread of failure years to average.
    const alreadyDepleted = currentPortfolio <= 0;
    return {
      yearsRemaining,
      deterministicEndingBalance: currentPortfolio,
      successProbability: alreadyDepleted ? 0 : 1,
      medianEndingBalance: currentPortfolio,
      withdrawalRate,
      averageFailureYear: alreadyDepleted ? 0 : null,
      averageFailureDate: alreadyDepleted ? asOfDate : null,
    };
  }

  const { endingBalance: deterministicEndingBalance } = runPath(
    currentPortfolio,
    annualBurnRate,
    wholeYears,
    fractionalYear,
    () => assumedAnnualReturn,
  );

  let successes = 0;
  const endingBalances: number[] = [];
  const failureYears: number[] = [];
  for (let trial = 0; trial < trials; trial++) {
    const { endingBalance, depleted, depletedAtYear } = runPath(
      currentPortfolio,
      annualBurnRate,
      wholeYears,
      fractionalYear,
      () => randomNormal(randomFn, assumedAnnualReturn, returnVolatility),
    );
    if (!depleted) successes++;
    else if (depletedAtYear !== null) failureYears.push(depletedAtYear);
    endingBalances.push(endingBalance);
  }

  const averageFailureYear =
    failureYears.length > 0 ? failureYears.reduce((sum, y) => sum + y, 0) / failureYears.length : null;

  return {
    yearsRemaining,
    deterministicEndingBalance,
    successProbability: successes / trials,
    medianEndingBalance: median(endingBalances),
    withdrawalRate,
    averageFailureYear,
    averageFailureDate: averageFailureYear !== null ? addYears(asOfDate, averageFailureYear) : null,
  };
}

export interface ScenarioLongevity {
  scenario: Scenario;
  /** True when this scenario's spend came from withdrawalRate × portfolio rather than a fixed dollar amount. */
  usesWithdrawalRate: boolean;
  resolvedAnnualSpend: number;
  /** resolvedAnnualSpend as a fraction of currentPortfolio — shown for every row regardless of spendMode, so rows entered as a fixed $ amount and ones entered as a rate are still directly comparable. 0 when there's no portfolio to draw against. */
  resolvedWithdrawalRate: number;
  resolvedEndDate: string; // '' when neither the scenario nor the page default has one set
  resolvedAssumedAnnualReturn: number;
  resolvedReturnVolatility: number;
  /** null when there's no end date to project against yet (see resolvedEndDate). */
  projection: LongevityResult | null;
}

/**
 * A saved scenario overrides any subset of the Longevity inputs — this resolves each
 * one (scenario value, else the page's current default) and runs the same projection
 * computeLongevityProjection does, so a what-ifs table can show several side by side.
 */
export function computeScenarioLongevity(
  scenario: Scenario,
  currentPortfolio: number,
  defaultAnnualSpend: number,
  defaultEndDate: string | undefined,
  defaultAssumedAnnualReturn: number,
  defaultReturnVolatility: number,
  asOfDate: string = todayISO(),
): ScenarioLongevity {
  const usesWithdrawalRate = scenario.spendMode === 'rate' && scenario.withdrawalRate !== undefined;
  const resolvedAnnualSpend = usesWithdrawalRate
    ? currentPortfolio * scenario.withdrawalRate!
    : (scenario.annualSpend ?? defaultAnnualSpend);
  const resolvedWithdrawalRate = currentPortfolio > 0 ? resolvedAnnualSpend / currentPortfolio : 0;
  const resolvedEndDate = scenario.endDate ?? defaultEndDate ?? '';
  const resolvedAssumedAnnualReturn = scenario.assumedAnnualReturn ?? defaultAssumedAnnualReturn;
  const resolvedReturnVolatility = scenario.returnVolatility ?? defaultReturnVolatility;

  return {
    scenario,
    usesWithdrawalRate,
    resolvedAnnualSpend,
    resolvedWithdrawalRate,
    resolvedEndDate,
    resolvedAssumedAnnualReturn,
    resolvedReturnVolatility,
    projection: resolvedEndDate
      ? computeLongevityProjection(
          currentPortfolio,
          resolvedAnnualSpend,
          resolvedAssumedAnnualReturn,
          resolvedReturnVolatility,
          resolvedEndDate,
          asOfDate,
        )
      : null,
  };
}
