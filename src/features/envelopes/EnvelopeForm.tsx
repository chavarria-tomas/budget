import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import CategoryPicker from '../categories/CategoryPicker';
import { getOrCreateCategory, renameCategory, findCategoryByName, updateCategory } from '../categories/api';
import type { Category } from '../categories/types';
import { upsertEnvelope } from './api';
import type { Envelope } from './types';
import { upsertRecurringRule } from '../recurring/api';
import { FREQUENCY_UNITS } from '../recurring/constants';
import type { RecurringRule } from '../recurring/types';

interface EnvelopeFormProps {
  period: string;
  editing?: Envelope;
  editingCategoryName?: string;
  categories: Category[];
  allEnvelopes: Envelope[];
  yearlyGoalAmount?: number;
  defaultCurrency: string;
  onDone: () => void;
}

export default function EnvelopeForm({
  period,
  editing,
  editingCategoryName,
  categories,
  allEnvelopes,
  yearlyGoalAmount,
  defaultCurrency,
  onDone,
}: EnvelopeFormProps) {
  const [categoryName, setCategoryName] = useState(editingCategoryName ?? '');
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
  const [parentCategoryId, setParentCategoryId] = useState(
    editing ? (categories.find((c) => c.id === editing.categoryId)?.parentCategoryId ?? '') : '',
  );
  // When creating a brand-new envelope (not editing), `categoryName` starts blank —
  // there's nothing to seed `parentCategoryId` from at mount. But the moment it's
  // typed/picked to match an EXISTING category, the "Group under" field must reflect
  // that category's real current parent, not stay stuck at '' — otherwise submitting
  // unconditionally writes parentCategoryId: undefined below, silently detaching an
  // already-parented category the instant you add another period's envelope for it
  // without re-picking its parent by hand. Gated on the name actually changing (not
  // on `categories` by reference, which the parent re-creates every render) so it
  // only overwrites a manual dropdown choice in response to the name changing, not
  // on unrelated re-renders.
  const lastSyncedCategoryNameRef = useRef(categoryName);
  useEffect(() => {
    if (editing || categoryName === lastSyncedCategoryNameRef.current) return;
    lastSyncedCategoryNameRef.current = categoryName;
    const match = categories.find((c) => c.name.trim().toLowerCase() === categoryName.trim().toLowerCase());
    setParentCategoryId(match?.parentCategoryId && match.parentCategoryId !== match.id ? match.parentCategoryId : '');
  }, [categoryName, categories, editing]);
  // Only offered when creating a new envelope — an existing envelope's category may
  // already have any number of recurring rules tied to it, so there's no single rule
  // to "sync" here, and re-offering this on every edit would just invite duplicates.
  const [addRecurring, setAddRecurring] = useState(false);
  const [recurringPayee, setRecurringPayee] = useState('');
  const [recurringAmount, setRecurringAmount] = useState('');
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

  // One level of nesting only: a category that already has a parent can't itself be
  // chosen as a parent — which also rules out cycles, since anything that's currently
  // a child of this category already has a parent (this one) and is excluded too.
  // Resolved by name (not just `editing`) so re-creating an envelope for a category
  // that already exists — e.g. recreating a deleted "container" entry — still
  // excludes that category from its own parent list, instead of letting it become
  // its own parent.
  const currentCategoryId = editing
    ? editing.categoryId
    : categories.find((c) => c.name.trim().toLowerCase() === categoryName.trim().toLowerCase())?.id;
  const eligibleParents = categories.filter((c) => c.id !== currentCategoryId && !c.parentCategoryId);
  // A category that already has children of its own can't be given a parent — that
  // would make a 2-level chain (grandparent → this → its children).
  const currentHasChildren = currentCategoryId
    ? categories.some((c) => c.parentCategoryId === currentCategoryId)
    : false;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!categoryName.trim()) {
      setError('Pick or create a category.');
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
    const recurringAmountNum = Number(recurringAmount);
    const recurringIntervalNum = Number(recurringInterval);
    if (!editing && addRecurring) {
      if (!Number.isFinite(recurringAmountNum) || recurringAmountNum === 0) {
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

    // Editing an existing envelope must rename its category in place rather than
    // resolving the (possibly changed) name via getOrCreateCategory — that path looks
    // up by name, finds no match for a genuinely new name, and creates a *new*
    // category instead of renaming, silently orphaning the original one.
    let categoryId: string;
    if (editing) {
      categoryId = editing.categoryId;
      if (categoryName.trim() !== (editingCategoryName ?? '').trim()) {
        const collision = await findCategoryByName(db, categoryName);
        if (collision && collision.id !== categoryId) {
          setError(`"${categoryName.trim()}" is already a different category — merging isn't supported yet.`);
          return;
        }
        await renameCategory(db, categoryId, categoryName);
      }
    } else {
      categoryId = await getOrCreateCategory(db, categoryName);
    }
    await updateCategory(db, categoryId, { parentCategoryId: parentCategoryId || undefined });

    const savingsTarget = hasTarget
      ? {
          amount: Number(targetAmount),
          targetDate: isYearly ? undefined : targetDate || undefined,
          recurs: isYearly ? ('yearly' as const) : undefined,
        }
      : undefined;

    await upsertEnvelope(db, {
      categoryId,
      period,
      budgetedOriginal,
      currency: currency.trim().toUpperCase() || defaultCurrency,
      savingsTarget,
    });

    if (!editing && addRecurring) {
      await upsertRecurringRule(db, undefined, {
        payee: recurringPayee || undefined,
        categoryId,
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
        <label htmlFor="env-category">Category</label>
        <CategoryPicker id="env-category" value={categoryName} onChange={setCategoryName} />
      </div>

      {eligibleParents.length > 0 && !currentHasChildren && (
        <div className="field-row">
          <label htmlFor="env-parent">Group under</label>
          <select id="env-parent" value={parentCategoryId} onChange={(e) => setParentCategoryId(e.target.value)}>
            <option value="">(none — top level)</option>
            {eligibleParents.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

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
            <div className="field-row">
              <label htmlFor="env-rec-amount">
                Amount <span className="hint">(negative for money out)</span>
              </label>
              <input
                id="env-rec-amount"
                type="number"
                step="0.01"
                value={recurringAmount}
                onChange={(e) => setRecurringAmount(e.target.value)}
                placeholder="-50.00"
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
                if (!recurringAmount && base > 0) setRecurringAmount(String(-base));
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
