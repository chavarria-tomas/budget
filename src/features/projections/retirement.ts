import { todayISO } from '../../core/period';
import type { Transaction } from '../transactions/types';
import { daysBetween, addYears, shiftDays } from './dateMath';

// Long-run nominal market return — an assumption the UI should let the user see/adjust,
// never a guarantee. Used only for the "grow with no further contributions" projections
// (Coast-FIRE, and the Longevity what-ifs' portfolio-at-a-future-date), since
// Stocks/401k are snapshot-tracked, not transaction-tracked, so there's no measured
// contribution rate to project forward with.
export const DEFAULT_ASSUMED_ANNUAL_RETURN = 0.07;

// Below this many observed days, extrapolating to a full year is unreliable enough to
// be actively misleading (one $3000 purchase on day one would otherwise annualize to
// $1M+/year) — floor the denominator here rather than let it collapse toward zero.
const MIN_OBSERVATION_DAYS = 30;

/**
 * Annualizes spending from however much trailing history actually exists, rather than
 * assuming a full `trailingMonths` elapsed — a brand-new budget with two weeks of data
 * still gets a (rough) annual estimate instead of a number that's silently too low.
 */
export function computeAnnualBurnRate(
  transactions: Transaction[],
  asOfDate: string = todayISO(),
  trailingMonths = 12,
): number {
  const cutoff = shiftDays(asOfDate, -Math.round(trailingMonths * 30.4375));
  const inWindow = transactions.filter((t) => !t.isTransfer && t.date >= cutoff && t.date <= asOfDate);
  if (inWindow.length === 0) return 0;

  const outflow = inWindow.reduce((sum, t) => sum + Math.max(0, -(t.amountUsd ?? 0)), 0);
  const earliestDate = inWindow.reduce((min, t) => (t.date < min ? t.date : min), asOfDate);
  const daysObserved = Math.max(MIN_OBSERVATION_DAYS, daysBetween(earliestDate, asOfDate));
  return (outflow / daysObserved) * 365;
}

export interface CoastFireResult {
  alreadyThere: boolean;
  requiredPortfolio: number;
  yearsToCoastFire: number | null; // null if unreachable (no portfolio/growth to compound)
  coastFireDate: string | null;
}

/** When would the current portfolio alone, compounding with no further contributions, cover `annualBurnRate` at `withdrawalRate`? */
export function computeCoastFire(
  currentPortfolio: number,
  annualBurnRate: number,
  withdrawalRate: number,
  assumedAnnualReturn: number = DEFAULT_ASSUMED_ANNUAL_RETURN,
  asOfDate: string = todayISO(),
): CoastFireResult {
  const requiredPortfolio = withdrawalRate > 0 ? annualBurnRate / withdrawalRate : Infinity;

  if (currentPortfolio >= requiredPortfolio) {
    return { alreadyThere: true, requiredPortfolio, yearsToCoastFire: 0, coastFireDate: asOfDate };
  }
  if (currentPortfolio <= 0 || assumedAnnualReturn <= 0 || !Number.isFinite(requiredPortfolio)) {
    return { alreadyThere: false, requiredPortfolio, yearsToCoastFire: null, coastFireDate: null };
  }

  const years = Math.log(requiredPortfolio / currentPortfolio) / Math.log(1 + assumedAnnualReturn);
  return { alreadyThere: false, requiredPortfolio, yearsToCoastFire: years, coastFireDate: addYears(asOfDate, years) };
}
