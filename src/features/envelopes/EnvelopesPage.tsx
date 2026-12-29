import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { currentPeriod, shiftPeriod, formatPeriodLabel } from '../../core/period';
import { computeCategoryEnvelopes, type EnvelopeComputed } from './rollover';
import { copyEnvelopesToPeriod } from './api';
import EnvelopeForm from './EnvelopeForm';
import EnvelopeList from './EnvelopeList';
import type { Envelope } from './types';

export default function EnvelopesPage() {
  const [period, setPeriod] = useState(currentPeriod());
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Envelope | undefined>(undefined);

  // All envelopes/transactions (not just this period) are needed so the rollover chain
  // for every category can be walked regardless of which period is currently in view.
  const allEnvelopes = useLiveQuery(() => db.envelopes.toArray(), [], []);
  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));

  const byCategory = new Map<string, Envelope[]>();
  for (const envelope of allEnvelopes ?? []) {
    const bucket = byCategory.get(envelope.categoryId);
    if (bucket) bucket.push(envelope);
    else byCategory.set(envelope.categoryId, [envelope]);
  }

  const SPARKLINE_WINDOW = 6;
  const computedThisPeriod: EnvelopeComputed[] = [];
  const spentHistoryByCategoryId = new Map<string, number[]>();
  for (const categoryEnvelopes of byCategory.values()) {
    const chain = computeCategoryEnvelopes(categoryEnvelopes, allTransactions ?? []);
    const upToThisPeriod = chain.filter((c) => c.envelope.period <= period);
    const thisOne = upToThisPeriod.find((c) => c.envelope.period === period);
    if (thisOne) {
      computedThisPeriod.push(thisOne);
      spentHistoryByCategoryId.set(
        thisOne.envelope.categoryId,
        upToThisPeriod.slice(-SPARKLINE_WINDOW).map((c) => c.spent),
      );
    }
  }
  computedThisPeriod.sort((a, b) =>
    (categoryNameById.get(a.envelope.categoryId) ?? '').localeCompare(
      categoryNameById.get(b.envelope.categoryId) ?? '',
    ),
  );

  const previousPeriod = shiftPeriod(period, -1);
  const hasPreviousPeriodEnvelopes = (allEnvelopes ?? []).some((e) => e.period === previousPeriod);

  function handleEdit(envelope: Envelope) {
    setEditing(envelope);
    setShowForm(true);
  }

  function handleDone() {
    setEditing(undefined);
    setShowForm(false);
  }

  async function handleCopyPrevious() {
    await copyEnvelopesToPeriod(db, previousPeriod, period);
  }

  return (
    <div>
      <h1>Envelopes</h1>

      <div className="period-switcher">
        <button type="button" onClick={() => setPeriod(shiftPeriod(period, -1))}>
          ← Previous
        </button>
        <strong>{formatPeriodLabel(period)}</strong>
        <button type="button" onClick={() => setPeriod(shiftPeriod(period, 1))}>
          Next →
        </button>
      </div>

      {hasPreviousPeriodEnvelopes && (
        <button type="button" onClick={handleCopyPrevious}>
          Copy budgets from {formatPeriodLabel(previousPeriod)}
        </button>
      )}

      <EnvelopeList
        computed={computedThisPeriod}
        categories={categories ?? []}
        spentHistoryByCategoryId={spentHistoryByCategoryId}
        onEdit={handleEdit}
      />

      {showForm ? (
        <EnvelopeForm
          period={period}
          editing={editing}
          editingCategoryName={editing ? categoryNameById.get(editing.categoryId) : undefined}
          categories={categories ?? []}
          onDone={handleDone}
        />
      ) : (
        <button type="button" onClick={() => setShowForm(true)}>
          Add envelope
        </button>
      )}
    </div>
  );
}
