import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { getProjectionAssumptions, setProjectionAssumptions, DEFAULT_ASSUMPTIONS } from './assumptions';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-projection-assumptions-${dbCounter++}`);
});

describe('projection assumptions', () => {
  it('returns the hardcoded defaults when nothing has been saved', async () => {
    expect(await getProjectionAssumptions(db)).toEqual(DEFAULT_ASSUMPTIONS);
  });

  it('persists and reloads a full override', async () => {
    const custom = {
      assumedAnnualReturn: 0.05,
      preserveCapitalRate: 0.025,
      spendDownRate: 0.06,
      burnRateTrailingMonths: 6,
      returnVolatility: 0.12,
    };
    await setProjectionAssumptions(db, custom);
    expect(await getProjectionAssumptions(db)).toEqual(custom);
  });

  it('fills in defaults for any field missing from a stored partial value', async () => {
    await db.meta.put({ key: 'projectionAssumptions', value: { assumedAnnualReturn: 0.1 } });
    const result = await getProjectionAssumptions(db);
    expect(result.assumedAnnualReturn).toBe(0.1);
    expect(result.preserveCapitalRate).toBe(DEFAULT_ASSUMPTIONS.preserveCapitalRate);
  });
});
