import { useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import CategoryPicker from '../categories/CategoryPicker';
import { getOrCreateCategory, renameCategory, findCategoryByName } from '../categories/api';
import { upsertEnvelope } from './api';
import type { Envelope } from './types';

interface EnvelopeFormProps {
  period: string;
  editing?: Envelope;
  editingCategoryName?: string;
  onDone: () => void;
}

export default function EnvelopeForm({ period, editing, editingCategoryName, onDone }: EnvelopeFormProps) {
  const [categoryName, setCategoryName] = useState(editingCategoryName ?? '');
  const [budgeted, setBudgeted] = useState(editing ? String(editing.budgeted) : '');
  const [hasTarget, setHasTarget] = useState(Boolean(editing?.savingsTarget));
  const [targetAmount, setTargetAmount] = useState(
    editing?.savingsTarget ? String(editing.savingsTarget.amount) : '',
  );
  const [targetDate, setTargetDate] = useState(editing?.savingsTarget?.targetDate ?? '');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const budgetedAmount = Number(budgeted);
    if (!Number.isFinite(budgetedAmount) || budgetedAmount < 0) {
      setError('Enter a non-negative budget amount.');
      return;
    }
    if (!categoryName.trim()) {
      setError('Pick or create a category.');
      return;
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
    const savingsTarget =
      hasTarget && targetAmount
        ? { amount: Number(targetAmount), targetDate: targetDate || undefined }
        : undefined;

    await upsertEnvelope(db, { categoryId, period, budgeted: budgetedAmount, savingsTarget });
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="envelope-form">
      <div className="field-row">
        <label htmlFor="env-category">Category</label>
        <CategoryPicker id="env-category" value={categoryName} onChange={setCategoryName} />
      </div>

      <div className="field-row">
        <label htmlFor="env-budgeted">Budget</label>
        <input
          id="env-budgeted"
          type="number"
          step="0.01"
          min="0"
          value={budgeted}
          onChange={(e) => setBudgeted(e.target.value)}
          placeholder="400.00"
          required
        />
      </div>

      <div className="field-row checkbox-row">
        <label>
          <input type="checkbox" checked={hasTarget} onChange={(e) => setHasTarget(e.target.checked)} />
          This is a savings goal (sinking fund) with a target balance
        </label>
      </div>

      {hasTarget && (
        <div className="field-row">
          <label htmlFor="env-target-amount">Target</label>
          <input
            id="env-target-amount"
            type="number"
            step="0.01"
            min="0"
            value={targetAmount}
            onChange={(e) => setTargetAmount(e.target.value)}
            placeholder="2000.00"
          />
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            aria-label="Target date (optional)"
          />
        </div>
      )}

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
