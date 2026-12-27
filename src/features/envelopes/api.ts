import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import type { Envelope } from './types';

export interface EnvelopeInput {
  categoryId: string;
  period: string;
  budgeted: number;
  savingsTarget?: Envelope['savingsTarget'];
}

/** Creates the category's envelope for a period, or updates it if one already exists. */
export async function upsertEnvelope(db: BudgetDB, input: EnvelopeInput): Promise<void> {
  const existing = await db.envelopes
    .where('categoryId')
    .equals(input.categoryId)
    .and((e) => e.period === input.period)
    .first();

  const id = existing?.id ?? crypto.randomUUID();
  const payload: Envelope = {
    id,
    categoryId: input.categoryId,
    period: input.period,
    budgeted: input.budgeted,
    savingsTarget: input.savingsTarget,
  };
  await appendEvent(db, 'envelope', id, existing ? 'update' : 'create', payload);
}

export async function deleteEnvelope(db: BudgetDB, id: string): Promise<void> {
  await appendEvent(db, 'envelope', id, 'delete', {});
}

/** Copies every envelope from one period to another, skipping categories that already have one there. */
export async function copyEnvelopesToPeriod(
  db: BudgetDB,
  fromPeriod: string,
  toPeriod: string,
): Promise<number> {
  const source = await db.envelopes.where('period').equals(fromPeriod).toArray();
  const alreadyInTarget = new Set(
    (await db.envelopes.where('period').equals(toPeriod).toArray()).map((e) => e.categoryId),
  );

  let copied = 0;
  for (const envelope of source) {
    if (alreadyInTarget.has(envelope.categoryId)) continue;
    await upsertEnvelope(db, {
      categoryId: envelope.categoryId,
      period: toPeriod,
      budgeted: envelope.budgeted,
      savingsTarget: envelope.savingsTarget,
    });
    copied++;
  }
  return copied;
}
