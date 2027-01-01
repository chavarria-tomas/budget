/** How a scenario's annual spend is determined. */
export type ScenarioSpendMode = 'fixed' | 'rate';

/**
 * A saved "what if" comparison against the Longevity projection — every field here
 * overrides the page-level default for this scenario only; leaving a field unset
 * means "use whatever's set above" (see computeScenarioLongevity).
 */
export interface Scenario {
  id: string;
  name: string;
  /** 'rate' uses withdrawalRate × current portfolio instead of annualSpend; undefined behaves like 'fixed'. */
  spendMode?: ScenarioSpendMode;
  /** Used when spendMode is 'fixed' (or unset) — overrides the page's current annual spend. */
  annualSpend?: number;
  /** Used when spendMode is 'rate' — a fraction of the current portfolio, e.g. 0.04 for 4%. */
  withdrawalRate?: number;
  /** Overrides the page's shared "Estimated end date". */
  endDate?: string;
  /** Overrides the saved assumed annual return. */
  assumedAnnualReturn?: number;
  /** Overrides the saved return volatility. */
  returnVolatility?: number;
  /** Manual display order (see moveScenarioInOrder) — unset until the user first reorders, falls back to name order until then. */
  sortOrder?: number;
}
