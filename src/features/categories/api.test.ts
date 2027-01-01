import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import {
  createCategory,
  findCategoryByName,
  moveCategoryInOrder,
  renameCategory,
  updateCategory,
  categoryUsage,
  describeCategoryUsage,
  deleteCategory,
  CategoryInUseError,
  ensureUncategorizedCategory,
} from './api';
import { UNCATEGORIZED_CATEGORY_ID, UNCATEGORIZED_CATEGORY_NAME } from './constants';
import type { Envelope } from '../envelopes/types';
import type { Transaction } from '../transactions/types';
import type { RecurringRule } from '../recurring/types';

function envelope(categoryId: string, seriesId: string = crypto.randomUUID()): Envelope {
  return { id: seriesId, seriesId, name: 'Envelope', categoryId, period: '2026-01', budgeted: 100 };
}

function transaction(envelopeId: string): Transaction {
  return {
    id: crypto.randomUUID(),
    accountId: 'account-1',
    date: '2026-01-15',
    splits: [{ envelopeId, amountOriginal: -10, amountUsd: -10 }],
    amountOriginal: -10,
    currency: 'USD',
    amountUsd: -10,
    fxStatus: 'resolved',
    isTransfer: false,
    needsConfirmation: false,
  };
}

function recurringRule(envelopeId: string): RecurringRule {
  return {
    id: crypto.randomUUID(),
    accountId: 'account-1',
    envelopeId,
    amountOriginal: -10,
    currency: 'USD',
    frequency: { unit: 'month', interval: 1 },
    nextDueDate: '2026-02-01',
    active: true,
  };
}

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-categories-${dbCounter++}`);
});

describe('renameCategory', () => {
  it('renames in place, keeping the same id', async () => {
    const id = await createCategory(db, 'Groceries');
    await renameCategory(db, id, 'Food & Dining');

    expect(await db.categories.count()).toBe(1); // not a new category
    expect((await db.categories.get(id))?.name).toBe('Food & Dining');
  });

  it('is a no-op for an id that does not exist', async () => {
    await expect(renameCategory(db, 'nonexistent', 'Whatever')).resolves.toBeUndefined();
    expect(await db.categories.count()).toBe(0);
  });
});

describe('updateCategory', () => {
  it('sets sortOrder without disturbing the name', async () => {
    const id = await createCategory(db, 'Gifts');
    await updateCategory(db, id, { sortOrder: 3 });

    const category = await db.categories.get(id);
    expect(category?.sortOrder).toBe(3);
    expect(category?.name).toBe('Gifts');
  });

  it('is a no-op for an id that does not exist', async () => {
    await expect(updateCategory(db, 'nonexistent', { sortOrder: 1 })).resolves.toBeUndefined();
  });
});

describe('moveCategoryInOrder', () => {
  it('swaps with the previous sibling and persists sortOrder for the whole group', async () => {
    const a = await createCategory(db, 'Alpha');
    const b = await createCategory(db, 'Bravo');
    const c = await createCategory(db, 'Charlie');

    await moveCategoryInOrder(db, c, 'up', [a, b, c]);

    expect((await db.categories.get(a))?.sortOrder).toBe(0);
    expect((await db.categories.get(c))?.sortOrder).toBe(1);
    expect((await db.categories.get(b))?.sortOrder).toBe(2);
  });

  it('swaps with the next sibling when moving down', async () => {
    const a = await createCategory(db, 'Alpha');
    const b = await createCategory(db, 'Bravo');

    await moveCategoryInOrder(db, a, 'down', [a, b]);

    expect((await db.categories.get(a))?.sortOrder).toBe(1);
    expect((await db.categories.get(b))?.sortOrder).toBe(0);
  });

  it('is a no-op at the top/bottom boundary', async () => {
    const a = await createCategory(db, 'Alpha');
    const b = await createCategory(db, 'Bravo');

    await moveCategoryInOrder(db, a, 'up', [a, b]);
    await moveCategoryInOrder(db, b, 'down', [a, b]);

    expect((await db.categories.get(a))?.sortOrder).toBeUndefined();
    expect((await db.categories.get(b))?.sortOrder).toBeUndefined();
  });

  it('is a no-op for an id not in the sibling list', async () => {
    const a = await createCategory(db, 'Alpha');
    await expect(moveCategoryInOrder(db, 'nonexistent', 'up', [a])).resolves.toBeUndefined();
    expect((await db.categories.get(a))?.sortOrder).toBeUndefined();
  });
});

describe('findCategoryByName', () => {
  it('finds a category case-insensitively', async () => {
    const id = await createCategory(db, 'Dining');
    const found = await findCategoryByName(db, 'DINING');
    expect(found?.id).toBe(id);
  });

  it('returns undefined when there is no match', async () => {
    expect(await findCategoryByName(db, 'Nope')).toBeUndefined();
  });
});

describe('categoryUsage', () => {
  it('counts a category referenced by an envelope', () => {
    expect(categoryUsage([envelope('cat-1')], [], []).get('cat-1')).toEqual({
      envelopeCount: 1,
      transactionCount: 0,
      recurringRuleCount: 0,
    });
  });

  it('counts a category referenced by a transaction split, resolved through its envelope', () => {
    const env = envelope('cat-1');
    expect(categoryUsage([env], [transaction(env.seriesId)], []).get('cat-1')?.transactionCount).toBe(1);
  });

  it('counts a category referenced by a recurring rule, resolved through its envelope', () => {
    const env = envelope('cat-1');
    expect(categoryUsage([env], [], [recurringRule(env.seriesId)]).get('cat-1')?.recurringRuleCount).toBe(1);
  });

  it('leaves an unreferenced category out of the map entirely', () => {
    expect(categoryUsage([envelope('cat-1')], [], []).has('lonely')).toBe(false);
  });

  it('adds up multiple references of the same kind', () => {
    expect(categoryUsage([envelope('cat-1'), envelope('cat-1')], [], []).get('cat-1')?.envelopeCount).toBe(2);
  });
});

describe('describeCategoryUsage', () => {
  it('lists only the non-zero kinds, pluralized correctly', () => {
    expect(describeCategoryUsage({ envelopeCount: 2, transactionCount: 1, recurringRuleCount: 0 })).toBe(
      '2 envelopes, 1 transaction',
    );
  });
});

describe('deleteCategory', () => {
  it('removes the category', async () => {
    const id = await createCategory(db, 'Unused');
    await deleteCategory(db, id);
    expect(await db.categories.get(id)).toBeUndefined();
  });

  it('refuses to delete a category that is still referenced, even if the caller never checked', async () => {
    const id = await createCategory(db, 'Rent');
    await db.envelopes.add(envelope(id));
    await expect(deleteCategory(db, id)).rejects.toThrow(CategoryInUseError);
    expect(await db.categories.get(id)).toBeDefined();
  });
});

describe('ensureUncategorizedCategory', () => {
  it('creates the Uncategorized category at its fixed id when none exists yet', async () => {
    await ensureUncategorizedCategory(db);
    const category = await db.categories.get(UNCATEGORIZED_CATEGORY_ID);
    expect(category?.name).toBe(UNCATEGORIZED_CATEGORY_NAME);
  });

  it('is a no-op if it already exists, rather than appending a redundant event every launch', async () => {
    await ensureUncategorizedCategory(db);
    await ensureUncategorizedCategory(db);
    const events = await db.events.where('entityId').equals(UNCATEGORIZED_CATEGORY_ID).toArray();
    expect(events).toHaveLength(1);
  });
});
