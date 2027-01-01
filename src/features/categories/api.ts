import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import type { Category } from './types';
import type { Envelope } from '../envelopes/types';
import type { Transaction } from '../transactions/types';
import type { RecurringRule } from '../recurring/types';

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
  patch: Partial<Pick<Category, 'name' | 'parentCategoryId' | 'sortOrder'>>,
): Promise<void> {
  const current = await db.categories.get(categoryId);
  if (!current) return;
  await appendEvent(db, 'category', categoryId, 'update', { ...current, ...patch });
}

/**
 * Moves a category one step up/down among its displayed siblings — top-level
 * categories together, or children of the same parent together — and persists
 * sortOrder = index for every sibling in `siblingIdsInOrder`. That list is always the
 * order currently on screen (alphabetical fallback or already-custom), so this
 * self-initializes a full manual order the first time a sibling group is reordered,
 * rather than requiring a separate one-time migration.
 */
export async function moveCategoryInOrder(
  db: BudgetDB,
  categoryId: string,
  direction: 'up' | 'down',
  siblingIdsInOrder: string[],
): Promise<void> {
  const index = siblingIdsInOrder.indexOf(categoryId);
  const swapWith = direction === 'up' ? index - 1 : index + 1;
  if (index === -1 || swapWith < 0 || swapWith >= siblingIdsInOrder.length) return;
  const reordered = [...siblingIdsInOrder];
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
  await Promise.all(reordered.map((id, i) => updateCategory(db, id, { sortOrder: i })));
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

/**
 * Every category id referenced from somewhere else — an envelope (any period), a
 * transaction split, a recurring rule, or as another category's parent. Deleting one
 * of these outright would orphan that reference; reassigning or cascading those is a
 * bigger feature than this guard is meant to cover, so deletion is limited to
 * categories with nothing pointing at them at all.
 */
export function categoriesInUse(
  categories: Category[],
  envelopes: Envelope[],
  transactions: Transaction[],
  recurringRules: RecurringRule[],
): Set<string> {
  const inUse = new Set<string>();
  for (const e of envelopes) inUse.add(e.categoryId);
  for (const tx of transactions) for (const s of tx.splits) inUse.add(s.categoryId);
  for (const r of recurringRules) inUse.add(r.categoryId);
  for (const c of categories) if (c.parentCategoryId) inUse.add(c.parentCategoryId);
  return inUse;
}

/** Only ever call this once `categoriesInUse` confirms nothing references this category. */
export async function deleteCategory(db: BudgetDB, categoryId: string): Promise<void> {
  await appendEvent(db, 'category', categoryId, 'delete', {});
}
