import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import type { Category } from './types';
import type { Envelope } from '../envelopes/types';
import type { Transaction } from '../transactions/types';
import type { RecurringRule } from '../recurring/types';
import { UNCATEGORIZED_CATEGORY_ID, UNCATEGORIZED_CATEGORY_NAME } from './constants';

export async function createCategory(db: BudgetDB, name: string): Promise<string> {
  const id = crypto.randomUUID();
  await appendEvent(db, 'category', id, 'create', { id, name });
  return id;
}

/**
 * Called once at app startup (see App.tsx) — mirrors ensureSeedAccounts. Every device
 * always has at least one category to fall back to: TransactionForm already resolves
 * a left-blank category split to "Uncategorized" by name, and EnvelopeForm's "pick an
 * existing category" dropdown has somewhere to start from fresh, rather than landing
 * on "no categories yet" the very first time the app is ever opened.
 */
export async function ensureUncategorizedCategory(db: BudgetDB): Promise<void> {
  const existing = await db.categories.get(UNCATEGORIZED_CATEGORY_ID);
  if (existing) return;
  await appendEvent(db, 'category', UNCATEGORIZED_CATEGORY_ID, 'create', {
    id: UNCATEGORIZED_CATEGORY_ID,
    name: UNCATEGORIZED_CATEGORY_NAME,
  });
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

export interface CategoryUsage {
  envelopeCount: number;
  transactionCount: number;
  recurringRuleCount: number;
  childCount: number;
}

/**
 * For every category referenced from somewhere else — an envelope (any period), a
 * transaction split, a recurring rule, or as another category's parent — counts what's
 * pointing at it, broken down by kind. Deleting one of these outright would orphan
 * that reference; reassigning or cascading those is a bigger feature than this guard
 * is meant to cover, so deletion is limited to categories with nothing pointing at
 * them at all (absent from the returned map). The breakdown exists so the UI can say
 * *why* a delete is blocked instead of just that it is.
 */
export function categoryUsage(
  categories: Category[],
  envelopes: Envelope[],
  transactions: Transaction[],
  recurringRules: RecurringRule[],
): Map<string, CategoryUsage> {
  const usage = new Map<string, CategoryUsage>();
  function bump(categoryId: string, key: keyof CategoryUsage) {
    const entry = usage.get(categoryId) ?? { envelopeCount: 0, transactionCount: 0, recurringRuleCount: 0, childCount: 0 };
    entry[key] += 1;
    usage.set(categoryId, entry);
  }
  for (const e of envelopes) bump(e.categoryId, 'envelopeCount');
  for (const tx of transactions) for (const s of tx.splits) bump(s.categoryId, 'transactionCount');
  for (const r of recurringRules) bump(r.categoryId, 'recurringRuleCount');
  for (const c of categories) if (c.parentCategoryId) bump(c.parentCategoryId, 'childCount');
  return usage;
}

/** A human-readable reason a delete is blocked, e.g. "2 envelopes, 1 transaction". */
export function describeCategoryUsage(usage: CategoryUsage): string {
  const parts: string[] = [];
  if (usage.envelopeCount > 0) parts.push(`${usage.envelopeCount} envelope${usage.envelopeCount === 1 ? '' : 's'}`);
  if (usage.transactionCount > 0) parts.push(`${usage.transactionCount} transaction${usage.transactionCount === 1 ? '' : 's'}`);
  if (usage.recurringRuleCount > 0) {
    parts.push(`${usage.recurringRuleCount} recurring rule${usage.recurringRuleCount === 1 ? '' : 's'}`);
  }
  if (usage.childCount > 0) parts.push(`${usage.childCount} child categor${usage.childCount === 1 ? 'y' : 'ies'}`);
  return parts.join(', ');
}

export class CategoryInUseError extends Error {}

/**
 * Deletes a category outright. Re-checks usage itself against the database at the
 * moment of deletion, rather than trusting the caller's (e.g. a disabled-button) guard
 * — that guard is computed from whatever data a live query last delivered to the UI,
 * which can be a render or two stale. Without this, a delete could slip through while
 * still referenced, orphaning whatever pointed at it.
 */
export async function deleteCategory(db: BudgetDB, categoryId: string): Promise<void> {
  const [categories, envelopes, transactions, recurringRules] = await Promise.all([
    db.categories.toArray(),
    db.envelopes.where('categoryId').equals(categoryId).toArray(),
    db.transactions.toArray(),
    db.recurringRules.toArray(),
  ]);
  const usage = categoryUsage(categories, envelopes, transactions, recurringRules).get(categoryId);
  if (usage) {
    throw new CategoryInUseError(`Can't delete — in use by ${describeCategoryUsage(usage)}.`);
  }
  await appendEvent(db, 'category', categoryId, 'delete', {});
}
