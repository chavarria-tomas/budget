import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';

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
