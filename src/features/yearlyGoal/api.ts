import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import type { YearlyGoal } from './types';

export async function getYearlyGoal(db: BudgetDB, year: string): Promise<YearlyGoal | undefined> {
  return db.yearlyGoals.where('year').equals(year).first();
}

/** Creates the year's goal, or updates it in place if one already exists. */
export async function upsertYearlyGoal(db: BudgetDB, year: string, targetAmount: number): Promise<void> {
  const existing = await getYearlyGoal(db, year);
  const id = existing?.id ?? crypto.randomUUID();
  const payload: YearlyGoal = { id, year, targetAmount };
  await appendEvent(db, 'yearlyGoal', id, existing ? 'update' : 'create', payload);
}
