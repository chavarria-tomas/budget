/**
 * A saved "what if" comparison against the Longevity projection — every field here
 * overrides the page-level default for this scenario only; leaving a field unset
 * means "use whatever's set above" (see computeScenarioLongevity).
 */
export interface Scenario {
  id: string;
  name: string;
  /** Overrides the page's current annual spend. */
  annualSpend?: number;
  /** Overrides the page's shared "Estimated end date". */
  endDate?: string;
  /** Overrides the saved assumed annual return. */
  assumedAnnualReturn?: number;
  /** Overrides the saved return volatility. */
  returnVolatility?: number;
  /** Manual display order (see moveScenarioInOrder) — unset until the user first reorders, falls back to name order until then. */
  sortOrder?: number;
}
