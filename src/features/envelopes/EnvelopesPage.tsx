import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { currentPeriod, shiftPeriod, formatPeriodLabel } from '../../core/period';
import { getDefaultCurrency } from '../../core/settings/currencyPreference';
import { computeCategoryEnvelopes, type EnvelopeComputed } from './rollover';
import { copyEnvelopesToPeriod } from './api';
import { getYearlyGoal, upsertYearlyGoal, retryYearlyGoalFx } from '../yearlyGoal/api';
import { categoryUsage } from '../categories/api';
import EnvelopeForm from './EnvelopeForm';
import EnvelopeList from './EnvelopeList';
import CategoryForm from '../categories/CategoryForm';
import type { Envelope } from './types';
import type { Category } from '../categories/types';

function money(n: number): string {
  return `$${n.toFixed(2)}`;
}

export default function EnvelopesPage() {
  const [period, setPeriod] = useState(currentPeriod());
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Envelope | undefined>(undefined);
  const [editingCategory, setEditingCategory] = useState<Category | undefined>(undefined);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [goalCurrencyInput, setGoalCurrencyInput] = useState('');

  // All envelopes/transactions (not just this period) are needed so the rollover chain
  // for every category can be walked regardless of which period is currently in view.
  const allEnvelopes = useLiveQuery(() => db.envelopes.toArray(), [], []);
  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const recurringRules = useLiveQuery(() => db.recurringRules.toArray(), [], []);
  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const categoryUsageById = categoryUsage(categories ?? [], allEnvelopes ?? [], allTransactions ?? [], recurringRules ?? []);
  const defaultCurrency = useLiveQuery(() => getDefaultCurrency(db), []);

  const year = period.slice(0, 4);
  const yearlyGoal = useLiveQuery(() => getYearlyGoal(db, year), [year]);
  // null only while a non-USD goal's fx resolution is still pending — there's no USD
  // figure yet to divide into a monthly estimate.
  const yearlyGoalMonthlyUsd =
    yearlyGoal === undefined
      ? undefined
      : (yearlyGoal.targetAmountUsd ?? (yearlyGoal.currency === 'USD' ? yearlyGoal.targetAmountOriginal : null));
  // Monthly envelope budgets are always USD (see Envelope.budgeted) — this is the
  // figure the goal is actually compared against, regardless of what currency the
  // goal itself was entered in.
  const committedThisYear = (allEnvelopes ?? [])
    .filter((e) => e.period.startsWith(year))
    .reduce((sum, e) => sum + e.budgeted, 0);

  async function handleSaveGoal(e: FormEvent) {
    e.preventDefault();
    const amount = Number(goalInput);
    if (!Number.isFinite(amount) || amount < 0) return;
    await upsertYearlyGoal(db, year, amount, goalCurrencyInput.trim().toUpperCase() || 'USD');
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
  const assignedThisPeriod = computedThisPeriod.reduce((sum, c) => sum + c.envelope.budgeted, 0);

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

  function handleEditCategory(category: Category) {
    setEditingCategory(category);
  }

  function handleCategoryDone() {
    setEditingCategory(undefined);
  }

  async function handleCopyPrevious() {
    await copyEnvelopesToPeriod(db, previousPeriod, period);
  }

  const envelopeForm = showForm ? (
    <EnvelopeForm
      period={period}
      editing={editing}
      editingCategoryName={editing ? categoryNameById.get(editing.categoryId) : undefined}
      categories={categories ?? []}
      allEnvelopes={allEnvelopes ?? []}
      yearlyGoalAmount={yearlyGoal?.targetAmountUsd ?? undefined}
      defaultCurrency={defaultCurrency ?? 'USD'}
      onDone={handleDone}
    />
  ) : null;

  // A category can outlive every envelope that ever referenced it (e.g. its only
  // envelope got deleted) — with nothing left pointing at it, it has no row anywhere
  // in EnvelopeList to hang an "Edit category" link off of, so without this it'd be
  // invisible and permanently stuck. `categoryUsage` leaves a category out of the map
  // entirely once nothing references it at all, which is exactly "orphaned" here.
  const orphanCategories = (categories ?? []).filter((c) => !categoryUsageById.get(c.id));

  const categoryEditForm = editingCategory ? (
    <CategoryForm
      category={editingCategory}
      categories={categories ?? []}
      usage={categoryUsageById.get(editingCategory.id)}
      onDone={handleCategoryDone}
    />
  ) : null;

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
            <input
              type="text"
              value={goalCurrencyInput}
              onChange={(e) => setGoalCurrencyInput(e.target.value)}
              maxLength={3}
              className="currency-input"
              aria-label="Yearly goal currency"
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
                {money(committedThisYear)} committed of {yearlyGoal.targetAmountOriginal.toFixed(2)}{' '}
                {yearlyGoal.currency}
                {yearlyGoal.currency !== 'USD' && yearlyGoal.targetAmountUsd !== null && (
                  <> (≈ {money(yearlyGoal.targetAmountUsd)})</>
                )}
                {yearlyGoalMonthlyUsd !== null && yearlyGoalMonthlyUsd !== undefined && (
                  <span className="hint"> — roughly {money(yearlyGoalMonthlyUsd / 12)}/month</span>
                )}
                {yearlyGoal.fxStatus === 'pending' && (
                  <>
                    {' '}
                    <span className="badge badge-warn">fx pending</span>{' '}
                    <button type="button" onClick={() => retryYearlyGoalFx(db, year)}>
                      Retry fx
                    </button>
                  </>
                )}
              </span>
            ) : (
              <span className="hint">No yearly goal set.</span>
            )}
            <button
              type="button"
              onClick={() => {
                setGoalInput(yearlyGoal ? String(yearlyGoal.targetAmountOriginal) : '');
                setGoalCurrencyInput(yearlyGoal?.currency ?? defaultCurrency ?? 'USD');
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

      <p className="hint">
        Assigned this month: <span className="tabular">{money(assignedThisPeriod)}</span>
      </p>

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
        editingEnvelopeId={editing?.id}
        editForm={editing ? envelopeForm : undefined}
        onEditCategory={handleEditCategory}
        editingCategoryId={editingCategory?.id}
        categoryEditForm={editingCategory ? categoryEditForm : undefined}
      />

      {!editing &&
        (showForm ? (
          envelopeForm
        ) : (
          <button type="button" onClick={() => setShowForm(true)}>
            Add envelope
          </button>
        ))}

      {orphanCategories.length > 0 && (
        <div className="orphan-categories">
          <p className="hint">No envelope left anywhere for:</p>
          {orphanCategories.map((category) =>
            editingCategory?.id === category.id ? (
              <div className="envelope-row envelope-card envelope-row-editing" key={category.id}>
                {categoryEditForm}
              </div>
            ) : (
              <div className="envelope-row envelope-card" key={category.id}>
                <div className="top-line">
                  <span className="cat-name">{category.name}</span>
                  <span className="actions">
                    <button type="button" className="secondary-link" onClick={() => handleEditCategory(category)}>
                      Edit category
                    </button>
                  </span>
                </div>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
