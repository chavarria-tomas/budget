import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { getYearlyGoal, upsertYearlyGoal, retryYearlyGoalFx } from './api';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-yearlygoal-${dbCounter++}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('upsertYearlyGoal / getYearlyGoal', () => {
  it('returns undefined when no goal is set for a year', async () => {
    expect(await getYearlyGoal(db, '2026')).toBeUndefined();
  });

  it('creates a USD goal, resolved immediately (no network call needed)', async () => {
    await upsertYearlyGoal(db, '2026', 40000, 'USD');
    const goal = await getYearlyGoal(db, '2026');
    expect(goal?.targetAmountOriginal).toBe(40000);
    expect(goal?.currency).toBe('USD');
    expect(goal?.targetAmountUsd).toBe(40000);
    expect(goal?.fxStatus).toBe('resolved');
  });

  it('updates the existing goal in place rather than creating a second one', async () => {
    await upsertYearlyGoal(db, '2026', 40000, 'USD');
    const firstId = (await getYearlyGoal(db, '2026'))?.id;
    await upsertYearlyGoal(db, '2026', 45000, 'USD');

    const goals = await db.yearlyGoals.toArray();
    expect(goals).toHaveLength(1);
    expect(goals[0].id).toBe(firstId);
    expect(goals[0].targetAmountUsd).toBe(45000);
  });

  it('keeps goals for different years independent', async () => {
    await upsertYearlyGoal(db, '2026', 40000, 'USD');
    await upsertYearlyGoal(db, '2027', 42000, 'USD');
    expect((await getYearlyGoal(db, '2026'))?.targetAmountUsd).toBe(40000);
    expect((await getYearlyGoal(db, '2027'))?.targetAmountUsd).toBe(42000);
  });

  it('converts a non-USD goal using the live FX rate', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ amount: 1, base: 'SGD', date: '2026-12-31', rates: { USD: 0.75 } }),
      }),
    );
    await upsertYearlyGoal(db, '2026', 40000, 'SGD');
    const goal = await getYearlyGoal(db, '2026');
    expect(goal?.currency).toBe('SGD');
    expect(goal?.targetAmountUsd).toBeCloseTo(30000);
    expect(goal?.fxStatus).toBe('resolved');
  });

  it('falls back to pending without throwing when the FX lookup fails, never blocking the save', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await upsertYearlyGoal(db, '2026', 40000, 'SGD');
    const goal = await getYearlyGoal(db, '2026');
    expect(goal?.fxStatus).toBe('pending');
    expect(goal?.targetAmountUsd).toBeNull();
    expect(goal?.targetAmountOriginal).toBe(40000); // original-currency amount is never lost
  });
});

describe('retryYearlyGoalFx', () => {
  it('resolves a previously-pending goal once the rate becomes available', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await upsertYearlyGoal(db, '2026', 40000, 'SGD');
    expect((await getYearlyGoal(db, '2026'))?.fxStatus).toBe('pending');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ amount: 1, base: 'SGD', date: '2026-12-31', rates: { USD: 0.75 } }),
      }),
    );
    expect(await retryYearlyGoalFx(db, '2026')).toBe(true);
    expect((await getYearlyGoal(db, '2026'))?.targetAmountUsd).toBeCloseTo(30000);
  });

  it('is a no-op when there is nothing pending', async () => {
    expect(await retryYearlyGoalFx(db, '2026')).toBe(false);
  });
});
