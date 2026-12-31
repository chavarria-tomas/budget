import type { BudgetDB } from '../../core/db/schema';
import { DEFAULT_ASSUMED_ANNUAL_RETURN } from './retirement';

const KEY = 'projectionAssumptions';

export interface ProjectionAssumptions {
  assumedAnnualReturn: number;
  preserveCapitalRate: number;
  spendDownRate: number;
  burnRateTrailingMonths: number;
  /** Annual standard deviation of returns — drives the longevity Monte Carlo spread, not the deterministic estimates above. */
  returnVolatility: number;
}

export const DEFAULT_ASSUMPTIONS: ProjectionAssumptions = {
  assumedAnnualReturn: DEFAULT_ASSUMED_ANNUAL_RETURN,
  preserveCapitalRate: 0.03,
  spendDownRate: 0.05,
  burnRateTrailingMonths: 12,
  returnVolatility: 0.15,
};

/** Merges in defaults for any field not yet saved, so adding a new assumption later never breaks existing users. */
export async function getProjectionAssumptions(db: BudgetDB): Promise<ProjectionAssumptions> {
  const record = await db.meta.get(KEY);
  const stored = (record?.value as Partial<ProjectionAssumptions> | undefined) ?? {};
  return { ...DEFAULT_ASSUMPTIONS, ...stored };
}

export async function setProjectionAssumptions(db: BudgetDB, assumptions: ProjectionAssumptions): Promise<void> {
  await db.meta.put({ key: KEY, value: assumptions });
}
