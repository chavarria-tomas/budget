import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import type { Category } from './types';

export async function createCategory(db: BudgetDB, name: string): Promise<string> {
  const id = crypto.randomUUID();
  await appendEvent(db, 'category', id, 'create', { id, name });
  return id;
}

export async function findCategoryByName(db: BudgetDB, name: string) {
  const normalized = name.trim().toLowerCase();
  const all = await db.categories.toArray();
  return all.find((c) => c.name.trim().toLowerCase() === normalized);
}

/** Looks up a category by exact name (case-insensitive), creating it if it doesn't exist yet. */
export async function getOrCreateCategory(db: BudgetDB, name: string): Promise<string> {
  const trimmed = name.trim();
  const existing = await findCategoryByName(db, trimmed);
  if (existing) return existing.id;
  return createCategory(db, trimmed);
}

/** Patches a category in place (same id) — merges `patch` onto the current record. */
export async function updateCategory(
  db: BudgetDB,
  categoryId: string,
  patch: Partial<Pick<Category, 'name' | 'parentCategoryId'>>,
): Promise<void> {
  const current = await db.categories.get(categoryId);
  if (!current) return;
  await appendEvent(db, 'category', categoryId, 'update', { ...current, ...patch });
}

/**
 * Renames a category in place (same id, so every envelope/transaction/recurring rule
 * referencing it keeps working unchanged). Distinct from `getOrCreateCategory`, which
 * resolves a *name* to a category — reusing that for an edit-in-place would look up the
 * new name, fail to find it, and create a brand-new category instead of renaming.
 */
export async function renameCategory(db: BudgetDB, categoryId: string, newName: string): Promise<void> {
  await updateCategory(db, categoryId, { name: newName.trim() });
}
