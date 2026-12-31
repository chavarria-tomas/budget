import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { currentPeriod, shiftPeriod, formatPeriodLabel } from '../../core/period';
import { computeCategoryEnvelopes, type EnvelopeComputed } from './rollover';
import { copyEnvelopesToPeriod } from './api';
import { getYearlyGoal, upsertYearlyGoal } from '../yearlyGoal/api';
import EnvelopeForm from './EnvelopeForm';
import EnvelopeList from './EnvelopeList';
import type { Envelope } from './types';

function money(n: number): string {
  return `$${n.toFixed(2)}`;
}

export default function EnvelopesPage() {
  const [period, setPeriod] = useState(currentPeriod());
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Envelope | undefined>(undefined);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');

  // All envelopes/transactions (not just this period) are needed so the rollover chain
  // for every category can be walked regardless of which period is currently in view.
  const allEnvelopes = useLiveQuery(() => db.envelopes.toArray(), [], []);
  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));

  const year = period.slice(0, 4);
  const yearlyGoal = useLiveQuery(() => getYearlyGoal(db, year), [year]);
  const committedThisYear = (allEnvelopes ?? [])
    .filter((e) => e.period.startsWith(year))
    .reduce((sum, e) => sum + e.budgeted, 0);

  async function handleSaveGoal(e: FormEvent) {
    e.preventDefault();
    const amount = Number(goalInput);
    if (!Number.isFinite(amount) || amount < 0) return;
    await upsertYearlyGoal(db, year, amount);
    setEditingGoal(false);
  }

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

      <div className="yearly-goal-section">
        <h2>Yearly goal for {year}</h2>
        {editingGoal ? (
          <form onSubmit={handleSaveGoal} className="field-row">
            <input
              type="number"
              step="0.01"
              min="0"
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder="40000.00"
              aria-label="Yearly goal amount"
              autoFocus
            />
            <button type="submit">Save</button>
            <button type="button" onClick={() => setEditingGoal(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <div className="field-row">
            {yearlyGoal ? (
              <span className="tabular">
                {money(committedThisYear)} committed of {money(yearlyGoal.targetAmount)}
              </span>
            ) : (
              <span className="hint">No yearly goal set.</span>
            )}
            <button
              type="button"
              onClick={() => {
                setGoalInput(yearlyGoal ? String(yearlyGoal.targetAmount) : '');
                setEditingGoal(true);
              }}
            >
              {yearlyGoal ? 'Edit goal' : 'Set a goal'}
            </button>
          </div>
        )}
      </div>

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
          allEnvelopes={allEnvelopes ?? []}
          yearlyGoalAmount={yearlyGoal?.targetAmount}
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
