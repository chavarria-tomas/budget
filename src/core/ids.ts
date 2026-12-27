import type { BudgetDB } from './db/schema';

const cache = new WeakMap<BudgetDB, string>();

export async function getDeviceId(db: BudgetDB): Promise<string> {
  const cached = cache.get(db);
  if (cached) return cached;
  const existing = await db.meta.get('deviceId');
  if (existing) {
    cache.set(db, existing.value as string);
    return existing.value as string;
  }
  const id = crypto.randomUUID();
  await db.meta.put({ key: 'deviceId', value: id });
  cache.set(db, id);
  return id;
}
