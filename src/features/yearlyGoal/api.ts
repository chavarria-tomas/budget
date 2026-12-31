import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import { resolveRate } from '../../core/fx/fxCache';
import { todayISO } from '../../core/period';
import type { YearlyGoal } from './types';

export async function getYearlyGoal(db: BudgetDB, year: string): Promise<YearlyGoal | undefined> {
  return db.yearlyGoals.where('year').equals(year).first();
}

/**
 * Creates the year's goal, or updates it in place if one already exists. Tries to
 * resolve the FX rate live (as of today — a goal has no natural transaction date to
 * anchor to), same as a transaction: only falls back to `pending` if the lookup itself
 * fails, and never blocks saving either way.
 */
export async function upsertYearlyGoal(
  db: BudgetDB,
  year: string,
  targetAmountOriginal: number,
  currency: string,
): Promise<void> {
  const existing = await getYearlyGoal(db, year);
  const id = existing?.id ?? crypto.randomUUID();
  const { status, rate } = await resolveRate(db, todayISO(), currency);
  const payload: YearlyGoal = {
    id,
    year,
    targetAmountOriginal,
    currency,
    targetAmountUsd: status === 'resolved' && rate !== null ? targetAmountOriginal * rate : null,
    fxStatus: status,
  };
  await appendEvent(db, 'yearlyGoal', id, existing ? 'update' : 'create', payload);
}

/** Retries FX resolution for a goal stuck pending. Returns whether it resolved. */
export async function retryYearlyGoalFx(db: BudgetDB, year: string): Promise<boolean> {
  const goal = await getYearlyGoal(db, year);
  if (!goal || goal.fxStatus !== 'pending') return false;
  await upsertYearlyGoal(db, year, goal.targetAmountOriginal, goal.currency);
  return (await getYearlyGoal(db, year))?.fxStatus === 'resolved';
}
