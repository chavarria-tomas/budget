import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import { resolveRate } from '../../core/fx/fxCache';
import { currentPeriod } from '../../core/period';
import {
  UNCATEGORIZED_CATEGORY_ID,
  UNCATEGORIZED_CATEGORY_NAME,
  UNCATEGORIZED_ENVELOPE_SERIES_ID,
} from '../categories/constants';
import type { Envelope } from './types';

export interface EnvelopeInput {
  name: string;
  categoryId: string;
  period: string;
  budgetedOriginal: number;
  currency: string;
  savingsTarget?: Envelope['savingsTarget'];
  /** Carries an existing series forward into a new period's row — omit to start a brand new series. */
  seriesId?: string;
}

/**
 * Creates a new envelope row (and, unless `seriesId` is given, a brand new series), or
 * updates an existing one in place when `id` is given. A category can hold any number
 * of envelopes, so (unlike categories/accounts) there's no categoryId+period lookup to
 * find "the" existing one — the caller always says exactly which row it means.
 *
 * The FX rate is resolved as of the period's first day (not "now"), so it stays locked
 * for the whole month no matter when within the month the envelope is edited — same
 * "never blocks saving" contract as a transaction: a lookup failure falls back to
 * treating budgetedOriginal as already-USD (flagged `pending`) rather than blocking,
 * since propagating a null here would break every rollover/sum that reads `budgeted`.
 *
 * Returns the row's id/seriesId — useful to a caller (e.g. EnvelopeForm) that needs to
 * reference the just-created envelope, such as wiring up a recurring rule against it.
 */
export async function upsertEnvelope(
  db: BudgetDB,
  id: string | undefined,
  input: EnvelopeInput,
): Promise<{ id: string; seriesId: string }> {
  const existing = id ? await db.envelopes.get(id) : undefined;
  const envelopeId = id ?? crypto.randomUUID();
  const seriesId = input.seriesId ?? existing?.seriesId ?? envelopeId;
  const { status, rate } = await resolveRate(db, `${input.period}-01`, input.currency);
  const budgeted = status === 'resolved' && rate !== null ? input.budgetedOriginal * rate : input.budgetedOriginal;

  const payload: Envelope = {
    id: envelopeId,
    seriesId,
    name: input.name,
    categoryId: input.categoryId,
    period: input.period,
    budgeted,
    currency: input.currency,
    budgetedOriginal: input.budgetedOriginal,
    fxStatus: status,
    savingsTarget: input.savingsTarget,
  };
  await appendEvent(db, 'envelope', envelopeId, existing ? 'update' : 'create', payload);
  return { id: envelopeId, seriesId };
}

/**
 * Called once at app startup (see App.tsx) — an envelope row whose last recorded
 * event predates the "envelopes get their own name" redesign has no `name` or
 * `seriesId` at all in its materialized object (old event payloads never wrote
 * those fields; TypeScript's `Envelope` type claims they're always present, but that
 * was only ever enforced for envelopes created after the redesign). Left alone, that
 * crashes the very first `.name.localeCompare(...)` anywhere in the app. Backfills
 * `seriesId` from the row's own id (pre-redesign, a row's identity already was just
 * itself — there was no cross-period series yet) and `name` from its category's name
 * (pre-redesign, a category effectively *was* the envelope's name). Same idempotent
 * "only touches what's actually missing" shape as the other ensure* seed functions —
 * a no-op on every subsequent launch once a row's been fixed once.
 */
export async function backfillEnvelopeIdentity(db: BudgetDB): Promise<void> {
  const [envelopes, categories] = await Promise.all([db.envelopes.toArray(), db.categories.toArray()]);
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  for (const envelope of envelopes) {
    if (envelope.name && envelope.seriesId) continue;
    const fixed: Envelope = {
      ...envelope,
      seriesId: envelope.seriesId ?? envelope.id,
      name: envelope.name ?? categoryNameById.get(envelope.categoryId) ?? 'Envelope',
    };
    await appendEvent(db, 'envelope', envelope.id, 'update', fixed);
  }
}

/** Retries FX resolution for an envelope budget stuck pending. Returns whether it resolved. */
export async function retryEnvelopeFx(db: BudgetDB, id: string): Promise<boolean> {
  const envelope = await db.envelopes.get(id);
  if (!envelope || envelope.fxStatus !== 'pending') return false;
  await upsertEnvelope(db, id, {
    name: envelope.name,
    categoryId: envelope.categoryId,
    period: envelope.period,
    budgetedOriginal: envelope.budgetedOriginal ?? envelope.budgeted,
    currency: envelope.currency ?? 'USD',
    savingsTarget: envelope.savingsTarget,
  });
  return (await db.envelopes.get(id))?.fxStatus === 'resolved';
}

/** One entry per distinct envelope series — the latest-period row wins for display name/category, since both can change going forward. */
export async function listEnvelopeSeries(
  db: BudgetDB,
): Promise<{ seriesId: string; name: string; categoryId: string }[]> {
  const all = await db.envelopes.toArray();
  const bySeries = new Map<string, Envelope[]>();
  for (const envelope of all) {
    // Falls back to the row's own id — belt-and-suspenders alongside
    // backfillEnvelopeIdentity (see above) for a legacy row this device hasn't run
    // that backfill on yet: without this, every such row would bucket together under
    // one shared `undefined` key instead of staying as distinct series.
    const seriesId = envelope.seriesId ?? envelope.id;
    const bucket = bySeries.get(seriesId);
    if (bucket) bucket.push(envelope);
    else bySeries.set(seriesId, [envelope]);
  }
  return [...bySeries.values()].map((rows) => {
    const latest = rows.reduce((a, b) => (a.period >= b.period ? a : b));
    return {
      seriesId: latest.seriesId ?? latest.id,
      name: latest.name ?? 'Envelope',
      categoryId: latest.categoryId,
    };
  });
}

/**
 * Called once at app startup (see App.tsx), right after ensureUncategorizedCategory —
 * a transaction/recurring rule always references a specific envelope, never a bare
 * category, so this guarantees there's always a valid one to fall back to. Only seeds
 * the very first row (for whatever period the app happens to first launch in); later
 * periods pick it up the same way any other series does, via copyEnvelopesToPeriod.
 */
export async function ensureUncategorizedEnvelope(db: BudgetDB): Promise<void> {
  const alreadyExists = (await db.envelopes.toArray()).some((e) => e.seriesId === UNCATEGORIZED_ENVELOPE_SERIES_ID);
  if (alreadyExists) return;
  await upsertEnvelope(db, UNCATEGORIZED_ENVELOPE_SERIES_ID, {
    name: UNCATEGORIZED_CATEGORY_NAME,
    categoryId: UNCATEGORIZED_CATEGORY_ID,
    period: currentPeriod(),
    budgetedOriginal: 0,
    currency: 'USD',
  });
}

export async function deleteEnvelope(db: BudgetDB, id: string): Promise<void> {
  await appendEvent(db, 'envelope', id, 'delete', {});
}

/** Copies every envelope series from one period to another, skipping series that already have a row there. */
export async function copyEnvelopesToPeriod(
  db: BudgetDB,
  fromPeriod: string,
  toPeriod: string,
): Promise<number> {
  const source = await db.envelopes.where('period').equals(fromPeriod).toArray();
  const alreadyInTarget = new Set(
    (await db.envelopes.where('period').equals(toPeriod).toArray()).map((e) => e.seriesId),
  );

  let copied = 0;
  for (const envelope of source) {
    if (alreadyInTarget.has(envelope.seriesId)) continue;
    await upsertEnvelope(db, undefined, {
      seriesId: envelope.seriesId,
      name: envelope.name,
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
