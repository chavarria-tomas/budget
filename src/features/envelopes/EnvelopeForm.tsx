import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import type { Category } from '../categories/types';
import { upsertEnvelope } from './api';
import type { Envelope } from './types';
import { upsertRecurringRule } from '../recurring/api';
import { FREQUENCY_UNITS } from '../recurring/constants';
import type { RecurringRule } from '../recurring/types';

interface EnvelopeFormProps {
  period: string;
  editing?: Envelope;
  categories: Category[];
  allEnvelopes: Envelope[];
  yearlyGoalAmount?: number;
  defaultCurrency: string;
  /** Pre-selects the category dropdown (e.g. "Add envelope" clicked from within a specific category) — still changeable, and ignored when editing. */
  initialCategoryId?: string;
  onDone: () => void;
}

export default function EnvelopeForm({
  period,
  editing,
  categories,
  allEnvelopes,
  yearlyGoalAmount,
  defaultCurrency,
  initialCategoryId,
  onDone,
}: EnvelopeFormProps) {
  // Free text, independent of the category's name — unlike Category, this stays
  // editable even once the envelope already exists.
  const [name, setName] = useState(editing?.name ?? '');
  // A category is a separate, deliberately-created thing (see CategoryForm) — this
  // form only ever picks one of the existing ones, never creates or renames.
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? initialCategoryId ?? '');
  const sortedCategories = categories.slice().sort((a, b) => a.name.localeCompare(b.name));
  const [budgeted, setBudgeted] = useState(
    editing ? String(editing.budgetedOriginal ?? editing.budgeted) : '',
  );
  const [currency, setCurrency] = useState(editing?.currency ?? defaultCurrency);
  // A free-text currency box in the main flow is too easy to fat-finger — same
  // collapsed-by-default pattern as TransactionForm, defaulting to the user's
  // configured default currency.
  const [showCurrency, setShowCurrency] = useState(editing ? editing.currency !== defaultCurrency : false);
  const [hasTarget, setHasTarget] = useState(Boolean(editing?.savingsTarget));
  const [isYearly, setIsYearly] = useState(editing?.savingsTarget?.recurs === 'yearly');
  const [targetAmount, setTargetAmount] = useState(
    editing?.savingsTarget ? String(editing.savingsTarget.amount) : '',
  );
  const [targetDate, setTargetDate] = useState(editing?.savingsTarget?.targetDate ?? '');
  // Only offered when creating a new envelope — an existing envelope's category may
  // already have any number of recurring rules tied to it, so there's no single rule
  // to "sync" here, and re-offering this on every edit would just invite duplicates.
  const [addRecurring, setAddRecurring] = useState(false);
  const [recurringPayee, setRecurringPayee] = useState('');
  const [recurringAmount, setRecurringAmount] = useState('');
  // A budgeted envelope is overwhelmingly a bill/payment, so money-out is the default —
  // same toggle as RecurringForm, so the magnitude-only amount field never needs a sign.
  const [recurringDirection, setRecurringDirection] = useState<'out' | 'in'>('out');
  const [recurringInterval, setRecurringInterval] = useState('1');
  const [recurringUnit, setRecurringUnit] = useState<RecurringRule['frequency']['unit']>('month');
  const [recurringNextDue, setRecurringNextDue] = useState(`${period}-01`);
  const [error, setError] = useState<string | null>(null);

  const monthlyContribution = Number(targetAmount) > 0 ? Number(targetAmount) / 12 : 0;

  // Best-effort live preview of what this envelope will convert to, using whatever
  // rate is already cached for this period's locked date — a plain Dexie read, so it
  // stays fast/synchronous-feeling. Falls back to 1:1 if nothing's cached yet (the
  // actual save always resolves properly regardless); this is informational only.
  const fxCacheKey = `${period}-01:${currency}`;
  const cachedRate = useLiveQuery(() => db.fxRates.get(fxCacheKey), [fxCacheKey]);
  const previewRate = currency === 'USD' ? 1 : (cachedRate?.rate ?? 1);

  // Reactive, not just "on submit" — the user sees the overage as soon as it would
  // apply, not only after clicking Add. Non-blocking: a monthly overage might be
  // entirely intentional, so this is informational only, never a validation error.
  const budgetedForWarning = (hasTarget && isYearly ? monthlyContribution : Number(budgeted) || 0) * previewRate;
  const year = period.slice(0, 4);
  const committedElsewhereThisYear = allEnvelopes
    .filter((e) => e.period.startsWith(year) && e.id !== editing?.id)
    .reduce((sum, e) => sum + e.budgeted, 0);
  const projectedYearTotal = committedElsewhereThisYear + budgetedForWarning;
  const yearlyOverage =
    yearlyGoalAmount !== undefined && projectedYearTotal > yearlyGoalAmount
      ? projectedYearTotal - yearlyGoalAmount
      : 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Name this envelope.');
      return;
    }
    if (!editing && !categoryId) {
      setError('Pick a category.');
      return;
    }
    if (hasTarget && isYearly && !(Number(targetAmount) > 0)) {
      setError('Enter the yearly target amount.');
      return;
    }
    const budgetedOriginal = hasTarget && isYearly ? monthlyContribution : Number(budgeted);
    if (!Number.isFinite(budgetedOriginal) || budgetedOriginal < 0) {
      setError('Enter a non-negative budget amount.');
      return;
    }

    // Validated before any writes, so a bad recurring field never leaves the envelope
    // half-saved with no matching rule.
    const recurringMagnitude = Math.abs(Number(recurringAmount));
    const recurringAmountNum = recurringMagnitude * (recurringDirection === 'out' ? -1 : 1);
    const recurringIntervalNum = Number(recurringInterval);
    if (!editing && addRecurring) {
      if (!Number.isFinite(recurringMagnitude) || recurringMagnitude === 0) {
        setError('Enter a non-zero amount for the recurring transaction.');
        return;
      }
      if (!Number.isInteger(recurringIntervalNum) || recurringIntervalNum <= 0) {
        setError('Enter a positive whole-number interval for the recurring transaction.');
        return;
      }
      if (!recurringNextDue) {
        setError('Enter a next-due date for the recurring transaction.');
        return;
      }
    }

    // An existing envelope's category is fixed — reassigning it to a different
    // category isn't something this form does (see CategoryForm for renaming it).
    const resolvedCategoryId = editing ? editing.categoryId : categoryId;

    const savingsTarget = hasTarget
      ? {
          amount: Number(targetAmount),
          targetDate: isYearly ? undefined : targetDate || undefined,
          recurs: isYearly ? ('yearly' as const) : undefined,
        }
      : undefined;

    const { seriesId } = await upsertEnvelope(db, editing?.id, {
      name: name.trim(),
      categoryId: resolvedCategoryId,
      period,
      budgetedOriginal,
      currency: currency.trim().toUpperCase() || defaultCurrency,
      savingsTarget,
    });

    if (!editing && addRecurring) {
      await upsertRecurringRule(db, undefined, {
        payee: recurringPayee || undefined,
        envelopeId: seriesId,
        amountOriginal: recurringAmountNum,
        currency: currency.trim().toUpperCase() || defaultCurrency,
        frequency: { unit: recurringUnit, interval: recurringIntervalNum },
        nextDueDate: recurringNextDue,
        active: true,
      });
    }

    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="envelope-form">
      <div className="field-row">
        <label htmlFor="env-name">Name</label>
        <input id="env-name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>

      <div className="field-row">
        <label htmlFor="env-category">Category</label>
        {editing ? (
          <span>{categories.find((c) => c.id === editing.categoryId)?.name ?? '—'}</span>
        ) : sortedCategories.length === 0 ? (
          <span className="hint">No categories yet — add one via "Add category" first.</span>
        ) : (
          <select id="env-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="" disabled>
              Select a category
            </option>
            {sortedCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {!(hasTarget && isYearly) && (
        <div className="field-row">
          <label htmlFor="env-budgeted">Budget</label>
          <input
            id="env-budgeted"
            type="number"
            step="0.01"
            min="0"
            value={budgeted}
            onChange={(e) => setBudgeted(e.target.value)}
            placeholder="400.00 (optional)"
          />
          {showCurrency ? (
            <>
              <input
                type="text"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                maxLength={3}
                className="currency-input"
                aria-label="Budget currency"
              />
              <button
                type="button"
                onClick={() => {
                  setShowCurrency(false);
                  setCurrency(defaultCurrency);
                }}
                aria-label={`Back to ${defaultCurrency}`}
              >
                ✕
              </button>
            </>
          ) : (
            <button type="button" className="secondary-link" onClick={() => setShowCurrency(true)}>
              {defaultCurrency} — different currency?
            </button>
          )}
        </div>
      )}
      {!(hasTarget && isYearly) && currency !== 'USD' && (
        <p className="hint">
          Locks to the exchange rate on {period}-01 — ≈ ${(budgetedForWarning || 0).toFixed(2)}
        </p>
      )}
      {!(hasTarget && isYearly) && !budgeted.trim() && (
        <p className="hint">Leave blank to just track spending here without a monthly budget.</p>
      )}

      <div className="field-row checkbox-row">
        <label>
          <input
            type="checkbox"
            checked={hasTarget}
            onChange={(e) => {
              setHasTarget(e.target.checked);
              if (!e.target.checked) setIsYearly(false);
            }}
          />
          This is a savings goal with a target amount
        </label>
      </div>

      {hasTarget && (
        <>
          <div className="field-row checkbox-row">
            <label>
              <input type="checkbox" checked={isYearly} onChange={(e) => setIsYearly(e.target.checked)} />
              Recurs yearly (e.g. gifts, insurance) — resets each year, rather than a one-time goal
            </label>
          </div>

          <div className="field-row">
            <label htmlFor="env-target-amount">{isYearly ? 'Yearly target' : 'Target'}</label>
            <input
              id="env-target-amount"
              type="number"
              step="0.01"
              min="0"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder={isYearly ? '1200.00' : '2000.00'}
            />
            <span className="hint">USD</span>
            {!isYearly && (
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                aria-label="Target date (optional)"
              />
            )}
          </div>

          {isYearly && (
            <p className="hint">Required monthly contribution: ${monthlyContribution.toFixed(2)}</p>
          )}
        </>
      )}

      {yearlyOverage > 0 && (
        <p className="form-error">
          This puts {year}'s committed budgets at ${projectedYearTotal.toFixed(2)} — ${yearlyOverage.toFixed(2)} over
          your ${yearlyGoalAmount!.toFixed(2)} yearly goal.
        </p>
      )}

      {!editing &&
        (addRecurring ? (
          <div className="field-row-group">
            <div className="field-row">
              <strong>Recurring transaction</strong>
              <button type="button" onClick={() => setAddRecurring(false)} aria-label="Remove recurring transaction">
                ✕
              </button>
            </div>
            <div className="field-row">
              <label htmlFor="env-rec-payee">Payee</label>
              <input
                id="env-rec-payee"
                type="text"
                value={recurringPayee}
                onChange={(e) => setRecurringPayee(e.target.value)}
              />
            </div>
            <div className="field-row direction-toggle" role="radiogroup" aria-label="Money direction">
              <label className={recurringDirection === 'out' ? 'direction-option-selected' : 'direction-option'}>
                <input
                  type="radio"
                  name="env-rec-direction"
                  checked={recurringDirection === 'out'}
                  onChange={() => setRecurringDirection('out')}
                />
                Money out
              </label>
              <label className={recurringDirection === 'in' ? 'direction-option-selected' : 'direction-option'}>
                <input
                  type="radio"
                  name="env-rec-direction"
                  checked={recurringDirection === 'in'}
                  onChange={() => setRecurringDirection('in')}
                />
                Money in
              </label>
            </div>
            <div className="field-row">
              <label htmlFor="env-rec-amount">Amount</label>
              <input
                id="env-rec-amount"
                type="number"
                step="0.01"
                min="0"
                value={recurringAmount}
                onChange={(e) => setRecurringAmount(e.target.value)}
                placeholder="50.00"
              />
            </div>
            <div className="field-row">
              <label htmlFor="env-rec-interval">Every</label>
              <input
                id="env-rec-interval"
                type="number"
                min="1"
                step="1"
                value={recurringInterval}
                onChange={(e) => setRecurringInterval(e.target.value)}
                className="interval-input"
              />
              <select
                value={recurringUnit}
                onChange={(e) => setRecurringUnit(e.target.value as RecurringRule['frequency']['unit'])}
              >
                {FREQUENCY_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                    {Number(recurringInterval) !== 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-row">
              <label htmlFor="env-rec-next-due">Next due</label>
              <input
                id="env-rec-next-due"
                type="date"
                value={recurringNextDue}
                onChange={(e) => setRecurringNextDue(e.target.value)}
              />
            </div>
          </div>
        ) : (
          <div className="field-row">
            <button
              type="button"
              className="secondary-link"
              onClick={() => {
                setAddRecurring(true);
                const base = hasTarget && isYearly ? monthlyContribution : Number(budgeted) || 0;
                if (!recurringAmount && base > 0) setRecurringAmount(String(base));
              }}
            >
              + Set up a recurring transaction for this envelope too
            </button>
          </div>
        ))}

      {error && <p className="form-error">{error}</p>}

      <div className="field-row">
        <button type="submit">{editing ? 'Save changes' : 'Add envelope'}</button>
        {editing && (
          <button type="button" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
