import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { getYearlyGoal, upsertYearlyGoal } from './api';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-yearlygoal-${dbCounter++}`);
});

describe('upsertYearlyGoal / getYearlyGoal', () => {
  it('returns undefined when no goal is set for a year', async () => {
    expect(await getYearlyGoal(db, '2026')).toBeUndefined();
  });

  it('creates a goal for a year', async () => {
    await upsertYearlyGoal(db, '2026', 40000);
    const goal = await getYearlyGoal(db, '2026');
    expect(goal?.targetAmount).toBe(40000);
  });

  it('updates the existing goal in place rather than creating a second one', async () => {
    await upsertYearlyGoal(db, '2026', 40000);
    const firstId = (await getYearlyGoal(db, '2026'))?.id;
    await upsertYearlyGoal(db, '2026', 45000);

    const goals = await db.yearlyGoals.toArray();
    expect(goals).toHaveLength(1);
    expect(goals[0].id).toBe(firstId);
    expect(goals[0].targetAmount).toBe(45000);
  });

  it('keeps goals for different years independent', async () => {
    await upsertYearlyGoal(db, '2026', 40000);
    await upsertYearlyGoal(db, '2027', 42000);
    expect((await getYearlyGoal(db, '2026'))?.targetAmount).toBe(40000);
    expect((await getYearlyGoal(db, '2027'))?.targetAmount).toBe(42000);
  });
});
