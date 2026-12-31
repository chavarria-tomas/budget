import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import { resolveRate } from '../../core/fx/fxCache';
import type { Envelope } from './types';

export interface EnvelopeInput {
  categoryId: string;
  period: string;
  budgetedOriginal: number;
  currency: string;
  savingsTarget?: Envelope['savingsTarget'];
}

/**
 * Creates the category's envelope for a period, or updates it if one already exists.
 * The FX rate is resolved as of the period's first day (not "now"), so it stays locked
 * for the whole month no matter when within the month the envelope is edited — same
 * "never blocks saving" contract as a transaction: a lookup failure falls back to
 * treating budgetedOriginal as already-USD (flagged `pending`) rather than blocking,
 * since propagating a null here would break every rollover/sum that reads `budgeted`.
 */
export async function upsertEnvelope(db: BudgetDB, input: EnvelopeInput): Promise<void> {
  const existing = await db.envelopes
    .where('categoryId')
    .equals(input.categoryId)
    .and((e) => e.period === input.period)
    .first();

  const id = existing?.id ?? crypto.randomUUID();
  const { status, rate } = await resolveRate(db, `${input.period}-01`, input.currency);
  const budgeted = status === 'resolved' && rate !== null ? input.budgetedOriginal * rate : input.budgetedOriginal;

  const payload: Envelope = {
    id,
    categoryId: input.categoryId,
    period: input.period,
    budgeted,
    currency: input.currency,
    budgetedOriginal: input.budgetedOriginal,
    fxStatus: status,
    savingsTarget: input.savingsTarget,
  };
  await appendEvent(db, 'envelope', id, existing ? 'update' : 'create', payload);
}

/** Retries FX resolution for an envelope budget stuck pending. Returns whether it resolved. */
export async function retryEnvelopeFx(db: BudgetDB, id: string): Promise<boolean> {
  const envelope = await db.envelopes.get(id);
  if (!envelope || envelope.fxStatus !== 'pending') return false;
  await upsertEnvelope(db, {
    categoryId: envelope.categoryId,
    period: envelope.period,
    budgetedOriginal: envelope.budgetedOriginal ?? envelope.budgeted,
    currency: envelope.currency ?? 'USD',
    savingsTarget: envelope.savingsTarget,
  });
  return (await db.envelopes.get(id))?.fxStatus === 'resolved';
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
      // Re-resolves fresh for the target period's own month-start rate, rather than
      // carrying over the source period's locked USD figure — a copied 500 SGD budget
      // should lock to the new month's rate, not reuse last month's.
      budgetedOriginal: envelope.budgetedOriginal ?? envelope.budgeted,
      currency: envelope.currency ?? 'USD',
      savingsTarget: envelope.savingsTarget,
    });
    copied++;
  }
  return copied;
}
