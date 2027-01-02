import { useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import { todayISO } from '../../core/period';
import EnvelopePicker from '../envelopes/EnvelopePicker';
import { listEnvelopeSeries } from '../envelopes/api';
import { UNCATEGORIZED_ENVELOPE_SERIES_ID } from '../categories/constants';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';
import { upsertRecurringRule } from './api';
import type { RecurringRule } from './types';
import { FREQUENCY_UNITS } from './constants';

const TRANSFER_TARGETS = [
  { id: STOCKS_ACCOUNT_ID, label: 'Stocks' },
  { id: ACCOUNT_401K_ID, label: '401k' },
];

interface RecurringFormProps {
  editing?: RecurringRule;
  editingEnvelopeName?: string;
  onDone: () => void;
  defaultCurrency: string;
}

export default function RecurringForm({ editing, editingEnvelopeName, onDone, defaultCurrency }: RecurringFormProps) {
  const [payee, setPayee] = useState(editing?.payee ?? '');
  const [envelopeName, setEnvelopeName] = useState(editingEnvelopeName ?? '');
  const [amount, setAmount] = useState(editing ? String(Math.abs(editing.amountOriginal)) : '');
  // Money out (a bill/payment) is the common case for a recurring rule, so the toggle
  // defaults there — same pattern as TransactionForm's direction toggle.
  const [direction, setDirection] = useState<'out' | 'in'>(
    editing ? (editing.amountOriginal < 0 ? 'out' : 'in') : 'out',
  );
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

    const magnitude = Math.abs(Number(amount));
    const intervalNum = Number(interval);
    if (!Number.isFinite(magnitude) || magnitude === 0) {
      setError('Enter a non-zero amount.');
      return;
    }
    const amountOriginal = magnitude * (direction === 'out' ? -1 : 1);
    if (!Number.isInteger(intervalNum) || intervalNum <= 0) {
      setError('Enter a positive whole-number interval.');
      return;
    }
    const trimmedName = envelopeName.trim();
    const series = await listEnvelopeSeries(db);
    const envelopeId = trimmedName
      ? (series.find((e) => e.name.toLowerCase() === trimmedName.toLowerCase())?.seriesId ??
        UNCATEGORIZED_ENVELOPE_SERIES_ID)
      : UNCATEGORIZED_ENVELOPE_SERIES_ID;
    await upsertRecurringRule(db, editing?.id, {
      payee: payee || undefined,
      envelopeId,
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
        <label htmlFor="rec-category">Envelope</label>
        <EnvelopePicker id="rec-category" value={envelopeName} onChange={setEnvelopeName} />
      </div>

      <div className="field-row direction-toggle" role="radiogroup" aria-label="Money direction">
        <label className={direction === 'out' ? 'direction-option-selected' : 'direction-option'}>
          <input
            type="radio"
            name="rec-direction"
            checked={direction === 'out'}
            onChange={() => setDirection('out')}
          />
          Money out
        </label>
        <label className={direction === 'in' ? 'direction-option-selected' : 'direction-option'}>
          <input
            type="radio"
            name="rec-direction"
            checked={direction === 'in'}
            onChange={() => setDirection('in')}
          />
          Money in
        </label>
      </div>

      <div className="field-row">
        <label htmlFor="rec-amount">Amount</label>
        <input
          id="rec-amount"
          type="number"
          step="0.01"
          min="0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="15.99"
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
