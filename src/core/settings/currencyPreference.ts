import type { BudgetDB } from '../db/schema';

const DEFAULT_CURRENCY_KEY = 'defaultCurrency';

/** The currency new transactions pre-fill with — 'USD' until the user sets otherwise. */
export async function getDefaultCurrency(db: BudgetDB): Promise<string> {
  const record = await db.meta.get(DEFAULT_CURRENCY_KEY);
  return (record?.value as string | undefined) ?? 'USD';
}

export async function setDefaultCurrency(db: BudgetDB, currency: string): Promise<void> {
  const normalized = currency.trim().toUpperCase();
  await db.meta.put({ key: DEFAULT_CURRENCY_KEY, value: normalized || 'USD' });
}
