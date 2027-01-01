import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { currentPeriod, shiftPeriod, formatPeriodLabel } from '../../core/period';
import { getDefaultCurrency } from '../../core/settings/currencyPreference';
import { computeSeriesEnvelopes, type EnvelopeComputed } from './rollover';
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
  // Set when "Add envelope" is clicked from within a specific category's expanded
  // list, so EnvelopeForm's category dropdown starts pre-selected to it instead of
  // blank.
  const [addingCategoryId, setAddingCategoryId] = useState<string | undefined>(undefined);
  const [editingCategory, setEditingCategory] = useState<Category | undefined>(undefined);
  const [showCategoryCreate, setShowCategoryCreate] = useState(false);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [goalCurrencyInput, setGoalCurrencyInput] = useState('');

  // All envelopes/transactions (not just this period) are needed so the rollover chain
  // for every category can be walked regardless of which period is currently in view.
  const allEnvelopes = useLiveQuery(() => db.envelopes.toArray(), [], []);
  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const recurringRules = useLiveQuery(() => db.recurringRules.toArray(), [], []);
  const categoryUsageById = categoryUsage(allEnvelopes ?? [], allTransactions ?? [], recurringRules ?? []);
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

  const bySeries = new Map<string, Envelope[]>();
  for (const envelope of allEnvelopes ?? []) {
    const bucket = bySeries.get(envelope.seriesId);
    if (bucket) bucket.push(envelope);
    else bySeries.set(envelope.seriesId, [envelope]);
  }

  const SPARKLINE_WINDOW = 6;
  const computedThisPeriod: EnvelopeComputed[] = [];
  const spentHistoryBySeriesId = new Map<string, number[]>();
  for (const seriesEnvelopes of bySeries.values()) {
    const chain = computeSeriesEnvelopes(seriesEnvelopes, allTransactions ?? []);
    const upToThisPeriod = chain.filter((c) => c.envelope.period <= period);
    const thisOne = upToThisPeriod.find((c) => c.envelope.period === period);
    if (thisOne) {
      computedThisPeriod.push(thisOne);
      spentHistoryBySeriesId.set(
        thisOne.envelope.seriesId,
        upToThisPeriod.slice(-SPARKLINE_WINDOW).map((c) => c.spent),
      );
    }
  }
  computedThisPeriod.sort((a, b) => (a.envelope.name ?? '').localeCompare(b.envelope.name ?? ''));
  const assignedThisPeriod = computedThisPeriod.reduce((sum, c) => sum + c.envelope.budgeted, 0);

  const previousPeriod = shiftPeriod(period, -1);
  const hasPreviousPeriodEnvelopes = (allEnvelopes ?? []).some((e) => e.period === previousPeriod);

  function handleEdit(envelope: Envelope) {
    setEditing(envelope);
    setAddingCategoryId(undefined);
    setShowForm(true);
  }

  function handleAddEnvelope(category?: Category) {
    setAddingCategoryId(category?.id);
    setShowForm(true);
  }

  function handleDone() {
    setEditing(undefined);
    setAddingCategoryId(undefined);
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
      categories={categories ?? []}
      allEnvelopes={allEnvelopes ?? []}
      yearlyGoalAmount={yearlyGoal?.targetAmountUsd ?? undefined}
      defaultCurrency={defaultCurrency ?? 'USD'}
      initialCategoryId={addingCategoryId}
      onDone={handleDone}
    />
  ) : null;

  const categoryEditForm = editingCategory ? (
    <CategoryForm
      category={editingCategory}
      usage={categoryUsageById.get(editingCategory.id)}
      onDone={handleCategoryDone}
    />
  ) : null;

  const categoryCreateForm = showCategoryCreate ? <CategoryForm onDone={() => setShowCategoryCreate(false)} /> : null;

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
        spentHistoryBySeriesId={spentHistoryBySeriesId}
        onEdit={handleEdit}
        editingEnvelopeId={editing?.id}
        editForm={editing ? envelopeForm : undefined}
        onEditCategory={handleEditCategory}
        editingCategoryId={editingCategory?.id}
        categoryEditForm={editingCategory ? categoryEditForm : undefined}
        onAddEnvelope={handleAddEnvelope}
      />

      {!editing &&
        (showForm ? (
          envelopeForm
        ) : (
          <div className="button-row">
            <button type="button" onClick={() => handleAddEnvelope()}>
              Add envelope
            </button>
            {!editingCategory && !showCategoryCreate && (
              <button type="button" onClick={() => setShowCategoryCreate(true)}>
                Add category
              </button>
            )}
          </div>
        ))}

      {!editing && !editingCategory && showCategoryCreate && categoryCreateForm}
    </div>
  );
}
