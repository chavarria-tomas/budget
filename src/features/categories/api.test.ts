import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { createCategory, findCategoryByName, getOrCreateCategory, renameCategory, updateCategory } from './api';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-categories-${dbCounter++}`);
});

describe('getOrCreateCategory', () => {
  it('creates a new category when no match exists', async () => {
    const id = await getOrCreateCategory(db, 'Groceries');
    expect((await db.categories.get(id))?.name).toBe('Groceries');
  });

  it('reuses an existing category case-insensitively', async () => {
    const id = await createCategory(db, 'Groceries');
    const resolved = await getOrCreateCategory(db, 'groceries');
    expect(resolved).toBe(id);
    expect(await db.categories.count()).toBe(1);
  });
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
  it('sets parentCategoryId without disturbing the name', async () => {
    const parentId = await createCategory(db, 'Gifts');
    const childId = await createCategory(db, 'Birthday gifts');
    await updateCategory(db, childId, { parentCategoryId: parentId });

    const child = await db.categories.get(childId);
    expect(child?.parentCategoryId).toBe(parentId);
    expect(child?.name).toBe('Birthday gifts');
  });

  it('is a no-op for an id that does not exist', async () => {
    await expect(updateCategory(db, 'nonexistent', { parentCategoryId: 'x' })).resolves.toBeUndefined();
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
