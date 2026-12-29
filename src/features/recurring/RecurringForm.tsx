import { useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import { todayISO } from '../../core/period';
import CategoryPicker from '../categories/CategoryPicker';
import { getOrCreateCategory } from '../categories/api';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';
import { upsertRecurringRule } from './api';
import type { RecurringRule } from './types';

const FREQUENCY_UNITS: RecurringRule['frequency']['unit'][] = ['day', 'week', 'month', 'year'];

const TRANSFER_TARGETS = [
  { id: STOCKS_ACCOUNT_ID, label: 'Stocks' },
  { id: ACCOUNT_401K_ID, label: '401k' },
];

interface RecurringFormProps {
  editing?: RecurringRule;
  editingCategoryName?: string;
  onDone: () => void;
  defaultCurrency: string;
}

export default function RecurringForm({ editing, editingCategoryName, onDone, defaultCurrency }: RecurringFormProps) {
  const [payee, setPayee] = useState(editing?.payee ?? '');
  const [categoryName, setCategoryName] = useState(editingCategoryName ?? '');
  const [amount, setAmount] = useState(editing ? String(editing.amountOriginal) : '');
  const [currency, setCurrency] = useState(editing?.currency ?? defaultCurrency);
  const [interval, setInterval] = useState(String(editing?.frequency.interval ?? 1));
  const [unit, setUnit] = useState<RecurringRule['frequency']['unit']>(editing?.frequency.unit ?? 'month');
  const [nextDueDate, setNextDueDate] = useState(editing?.nextDueDate ?? todayISO());
  const [active, setActive] = useState(editing?.active ?? true);
  // Transfers are rare, so collapsed behind a secondary toggle rather than a checkbox
  // in the main flow — same pattern as TransactionForm.
  const [isTransfer, setIsTransfer] = useState(editing?.isTransfer ?? false);
  const [transferAccountId, setTransferAccountId] = useState(
    editing?.transferAccountId ?? TRANSFER_TARGETS[0].id,
  );
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const amountOriginal = Number(amount);
    const intervalNum = Number(interval);
    if (!Number.isFinite(amountOriginal) || amountOriginal === 0) {
      setError('Enter a non-zero amount.');
      return;
    }
    if (!Number.isInteger(intervalNum) || intervalNum <= 0) {
      setError('Enter a positive whole-number interval.');
      return;
    }
    if (!categoryName.trim()) {
      setError('Pick or create a category.');
      return;
    }

    const categoryId = await getOrCreateCategory(db, categoryName);
    await upsertRecurringRule(db, editing?.id, {
      payee: payee || undefined,
      categoryId,
      amountOriginal,
      currency: currency.trim().toUpperCase() || defaultCurrency,
      frequency: { unit, interval: intervalNum },
      nextDueDate,
      active,
      isTransfer,
      transferAccountId: isTransfer ? transferAccountId : undefined,
    });
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="recurring-form">
      <div className="field-row">
        <label htmlFor="rec-payee">Payee</label>
        <input id="rec-payee" type="text" value={payee} onChange={(e) => setPayee(e.target.value)} />
      </div>

      <div className="field-row">
        <label htmlFor="rec-category">Category</label>
        <CategoryPicker id="rec-category" value={categoryName} onChange={setCategoryName} />
      </div>

      <div className="field-row">
        <label htmlFor="rec-amount">
          Amount <span className="hint">(negative for money out)</span>
        </label>
        <input
          id="rec-amount"
          type="number"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="-15.99"
          required
        />
        <input
          type="text"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          maxLength={3}
          className="currency-input"
          aria-label="Currency"
        />
      </div>

      <div className="field-row">
        <label htmlFor="rec-interval">Every</label>
        <input
          id="rec-interval"
          type="number"
          min="1"
          step="1"
          value={interval}
          onChange={(e) => setInterval(e.target.value)}
          className="interval-input"
        />
        <select value={unit} onChange={(e) => setUnit(e.target.value as RecurringRule['frequency']['unit'])}>
          {FREQUENCY_UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
              {Number(interval) !== 1 ? 's' : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="field-row">
        <label htmlFor="rec-next-due">Next due</label>
        <input
          id="rec-next-due"
          type="date"
          value={nextDueDate}
          onChange={(e) => setNextDueDate(e.target.value)}
          required
        />
      </div>

      <div className="field-row">
        {isTransfer ? (
          <>
            <select value={transferAccountId} onChange={(e) => setTransferAccountId(e.target.value)}>
              {TRANSFER_TARGETS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <span className="hint">transfer</span>
            <button type="button" onClick={() => setIsTransfer(false)} aria-label="Remove transfer">
              ✕
            </button>
          </>
        ) : (
          <button type="button" className="secondary-link" onClick={() => setIsTransfer(true)}>
            + This is a transfer to/from Stocks or 401k instead
          </button>
        )}
      </div>

      <div className="field-row checkbox-row">
        <label>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Active
        </label>
      </div>

      {error && <p className="form-error">{error}</p>}

      <div className="field-row">
        <button type="submit">{editing ? 'Save changes' : 'Add recurring rule'}</button>
        {editing && (
          <button type="button" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
