import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { todayISO, currentPeriod } from '../../core/period';
import { listEnvelopeSeries } from '../envelopes/api';
import { UNCATEGORIZED_ENVELOPE_SERIES_ID } from '../categories/constants';
import EnvelopePicker from '../envelopes/EnvelopePicker';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';
import { createTransaction, updateTransaction, type TransactionFormInput } from './api';
import { suggestEnvelopeForPayee } from './suggestCategory';
import type { Transaction } from './types';

const TRANSFER_TARGETS = [
  { id: STOCKS_ACCOUNT_ID, label: 'Stocks' },
  { id: ACCOUNT_401K_ID, label: '401k' },
];

interface SplitRow {
  key: string;
  envelopeName: string;
  amount: string;
}

function centsEqual(a: number, b: number): boolean {
  return Math.round(a * 100) === Math.round(b * 100);
}

interface TransactionFormProps {
  editing?: Transaction;
  envelopeNameBySeriesId: Map<string, string>;
  onDone: () => void;
  /** New transactions pre-fill with this currency — the user's configured default. */
  defaultCurrency: string;
}

export default function TransactionForm({
  editing,
  envelopeNameBySeriesId,
  onDone,
  defaultCurrency,
}: TransactionFormProps) {
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [payee, setPayee] = useState(editing?.payee ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [amount, setAmount] = useState(editing ? String(Math.abs(editing.amountOriginal)) : '');
  // Money out is the common case (an expense); money in (income) is the exception,
  // so the toggle defaults to 'out' and the amount field always holds a magnitude.
  const [direction, setDirection] = useState<'out' | 'in'>(
    editing ? (editing.amountOriginal < 0 ? 'out' : 'in') : 'out',
  );
  const [currency, setCurrency] = useState(editing?.currency ?? defaultCurrency);
  // A free-text currency box sitting in the main flow of every transaction is too easy
  // to fat-finger on mobile (a stray character there sends a real, likely-failing FX
  // lookup instead of defaulting to USD) — so, like the transfer toggle below, it
  // starts collapsed and only appears when a transaction is genuinely foreign-currency.
  const [showCurrency, setShowCurrency] = useState(editing ? editing.currency !== defaultCurrency : false);
  // Transfers are rare, so they start collapsed behind a secondary toggle rather than
  // a checkbox sitting in the main flow of every transaction.
  const [isTransfer, setIsTransfer] = useState(editing?.isTransfer ?? false);
  const [transferAccountId, setTransferAccountId] = useState(
    editing?.transferAccountId ?? TRANSFER_TARGETS[0].id,
  );
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const [tagDraft, setTagDraft] = useState('');
  const [tagSuggestOpen, setTagSuggestOpen] = useState(false);
  const tagFieldRef = useRef<HTMLDivElement>(null);
  const [payeeSuggestOpen, setPayeeSuggestOpen] = useState(false);
  const payeeFieldRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  function addTag(tag: string) {
    if (tag && !tags.includes(tag)) setTags([...tags, tag]);
    setTagDraft('');
    setTagSuggestOpen(false);
  }

  function addTagFromDraft() {
    addTag(tagDraft.trim());
  }

  function removeTag(tag: string) {
    setTags(tags.filter((t) => t !== tag));
  }

  useEffect(() => {
    function handlePointerDown(e: MouseEvent) {
      if (tagFieldRef.current && !tagFieldRef.current.contains(e.target as Node)) setTagSuggestOpen(false);
      if (payeeFieldRef.current && !payeeFieldRef.current.contains(e.target as Node)) setPayeeSuggestOpen(false);
    }
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const existingTags = [...new Set(allTransactions.flatMap((t) => t.tags ?? []))].sort((a, b) =>
    a.localeCompare(b),
  );
  const tagQuery = tagDraft.trim().toLowerCase();
  const tagSuggestions = existingTags
    .filter((t) => !tags.includes(t))
    .filter((t) => (tagQuery ? t.toLowerCase().includes(tagQuery) : true))
    .filter((t) => t.toLowerCase() !== tagQuery)
    .slice(0, 20);
  const existingPayees = [...new Set(allTransactions.map((t) => t.payee).filter((p): p is string => !!p))].sort(
    (a, b) => a.localeCompare(b),
  );
  const payeeQuery = payee.trim().toLowerCase();
  const payeeSuggestions = existingPayees
    .filter((p) => (payeeQuery ? p.toLowerCase().includes(payeeQuery) : true))
    .filter((p) => p.toLowerCase() !== payeeQuery)
    .slice(0, 20);
  const thisPeriod = currentPeriod();
  const envelopesThisPeriod = useLiveQuery(
    () => db.envelopes.where('period').equals(thisPeriod).toArray(),
    [thisPeriod],
    [],
  );
  const priorityNames = [...new Set(envelopesThisPeriod.map((e) => e.name))].sort((a, b) => a.localeCompare(b));

  const [splits, setSplits] = useState<SplitRow[]>(() => {
    if (editing && editing.splits.length > 0) {
      return editing.splits.map((s) => ({
        key: crypto.randomUUID(),
        envelopeName: envelopeNameBySeriesId.get(s.envelopeId) ?? '',
        amount: String(Math.abs(s.amountOriginal)),
      }));
    }
    return [
      { key: crypto.randomUUID(), envelopeName: '', amount: editing ? String(Math.abs(editing.amountOriginal)) : '' },
    ];
  });
  // Auto-sync the single split's amount to the total while there's only one row —
  // the moment a second split is added, allocation becomes the user's job.
  const [autoSync, setAutoSync] = useState(splits.length === 1);

  function handleAmountChange(next: string) {
    setAmount(next);
    if (autoSync && splits.length === 1) {
      setSplits([{ ...splits[0], amount: next }]);
    }
  }

  function updateSplit(index: number, patch: Partial<SplitRow>) {
    setSplits(splits.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  function addSplit() {
    setAutoSync(false);
    if (splits.length === 1) {
      // Entering multi-envelope mode: the total no longer belongs to any one envelope, so the
      // lone row's previously-picked envelope/auto-filled amount shouldn't linger as a default —
      // every row starts blank and the user allocates all of them from scratch.
      setSplits([
        { key: crypto.randomUUID(), envelopeName: '', amount: '0' },
        { key: crypto.randomUUID(), envelopeName: '', amount: '0' },
      ]);
      return;
    }
    setSplits([...splits, { key: crypto.randomUUID(), envelopeName: '', amount: '0' }]);
  }

  function removeSplit(index: number) {
    setSplits(splits.filter((_, i) => i !== index));
  }

  // Suggest an envelope from the last time this payee was used — only when there's a
  // single, still-empty split, so it never clobbers something the user already picked.
  // Takes the payee value explicitly rather than reading the `payee` state, since a
  // suggestion click sets the payee and wants to suggest from it in the same tick —
  // reading state here would still see the pre-click value.
  function suggestEnvelopeFromPayee(payeeValue: string) {
    if (editing || splits.length !== 1 || splits[0].envelopeName.trim()) return;
    const envelopeId = suggestEnvelopeForPayee(allTransactions ?? [], payeeValue);
    const envelopeName = envelopeId ? envelopeNameBySeriesId.get(envelopeId) : undefined;
    if (envelopeName) setSplits([{ ...splits[0], envelopeName }]);
  }

  function handlePayeeBlur() {
    suggestEnvelopeFromPayee(payee);
  }

  const splitTotal = splits.reduce((sum, s) => sum + Math.abs(Number(s.amount) || 0), 0);
  const totalAmount = Math.abs(Number(amount) || 0);
  const showAllocationHint = splits.length > 1;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const magnitude = Math.abs(Number(amount));
    if (!Number.isFinite(magnitude) || magnitude === 0) {
      setError('Enter a non-zero amount.');
      return;
    }
    const sign = direction === 'out' ? -1 : 1;
    const amountOriginal = magnitude * sign;
    if (splits.length > 1 && !centsEqual(splitTotal, magnitude)) {
      setError(
        `Splits must add up to the transaction total ($${magnitude.toFixed(2)}) — currently $${splitTotal.toFixed(2)}.`,
      );
      return;
    }

    const series = await listEnvelopeSeries(db);
    const resolvedSplits = splits.map((s) => {
      const trimmedName = s.envelopeName.trim();
      const envelopeId = trimmedName
        ? (series.find((e) => e.name.toLowerCase() === trimmedName.toLowerCase())?.seriesId ??
          UNCATEGORIZED_ENVELOPE_SERIES_ID)
        : UNCATEGORIZED_ENVELOPE_SERIES_ID;
      return {
        envelopeId,
        amountOriginal: splits.length === 1 ? amountOriginal : Math.abs(Number(s.amount)) * sign,
      };
    });

    // Commit a not-yet-added tag still sitting in the draft field — pressing submit
    // without first pressing Enter/comma shouldn't silently drop it.
    const pendingTag = tagDraft.trim();
    const finalTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    const input: TransactionFormInput = {
      date,
      payee: payee || undefined,
      notes: notes || undefined,
      amountOriginal,
      currency: currency.trim().toUpperCase() || defaultCurrency,
      splits: resolvedSplits,
      isTransfer,
      transferAccountId: isTransfer ? transferAccountId : undefined,
      tags: finalTags,
    };

    if (editing) {
      await updateTransaction(db, editing.id, input);
    } else {
      await createTransaction(db, input);
    }
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="transaction-form">
      <div className="field-row">
        <label htmlFor="tx-date">Date</label>
        <input id="tx-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </div>

      <div className="field-row direction-toggle" role="radiogroup" aria-label="Money direction">
        <label className={direction === 'out' ? 'direction-option-selected' : 'direction-option'}>
          <input
            type="radio"
            name="tx-direction"
            checked={direction === 'out'}
            onChange={() => setDirection('out')}
          />
          Money out
        </label>
        <label className={direction === 'in' ? 'direction-option-selected' : 'direction-option'}>
          <input type="radio" name="tx-direction" checked={direction === 'in'} onChange={() => setDirection('in')} />
          Money in
        </label>
      </div>

      <div className="field-row">
        <label htmlFor="tx-amount">Amount</label>
        <input
          id="tx-amount"
          type="number"
          step="0.01"
          min="0"
          value={amount}
          onChange={(e) => handleAmountChange(e.target.value)}
          placeholder="42.50"
          required
        />
        {showCurrency ? (
          <>
            <input
              id="tx-currency"
              type="text"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              maxLength={3}
              className="currency-input"
              aria-label="Currency"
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

      <div className="splits">
        {splits.map((split, i) => (
          <div className="field-row split-row" key={split.key}>
            <label htmlFor={`tx-category-${i}`}>{i === 0 ? 'Envelope' : ''}</label>
            <EnvelopePicker
              id={`tx-category-${i}`}
              value={split.envelopeName}
              onChange={(name) => updateSplit(i, { envelopeName: name })}
              priorityNames={priorityNames}
            />
            {splits.length > 1 && (
              <input
                type="number"
                step="0.01"
                value={split.amount}
                onChange={(e) => updateSplit(i, { amount: e.target.value })}
                aria-label={`Split ${i + 1} amount`}
                className="split-amount-input"
              />
            )}
            {splits.length > 1 && (
              <button type="button" onClick={() => removeSplit(i)} aria-label="Remove split">
                ✕
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={addSplit}>
          {splits.length === 1 ? 'Split across multiple envelopes' : '+ Add another envelope'}
        </button>
        {showAllocationHint && (
          <p className={centsEqual(splitTotal, totalAmount) ? 'hint' : 'form-error'}>
            {centsEqual(splitTotal, totalAmount)
              ? 'Fully allocated'
              : totalAmount - splitTotal > 0
                ? `$${(totalAmount - splitTotal).toFixed(2)} left to allocate`
                : `$${(splitTotal - totalAmount).toFixed(2)} over — reduce a split`}
          </p>
        )}
      </div>

      <div className="field-row">
        <label htmlFor="tx-payee">Payee</label>
        <div className="typeahead-field" ref={payeeFieldRef}>
          <input
            id="tx-payee"
            type="text"
            value={payee}
            onChange={(e) => {
              setPayee(e.target.value);
              setPayeeSuggestOpen(true);
            }}
            onFocus={() => setPayeeSuggestOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setPayeeSuggestOpen(false);
            }}
            onBlur={() => {
              setPayeeSuggestOpen(false);
              handlePayeeBlur();
            }}
            autoComplete="off"
            role="combobox"
            aria-expanded={payeeSuggestOpen && payeeSuggestions.length > 0}
            aria-autocomplete="list"
          />
          {payeeSuggestOpen && payeeSuggestions.length > 0 && (
            <ul className="typeahead-suggestions" role="listbox">
              {payeeSuggestions.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    // preventDefault keeps the input from blurring before this click
                    // registers — without it, the outside-click handler above (or a
                    // plain blur) would close the list first and swallow the tap.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setPayee(name);
                      setPayeeSuggestOpen(false);
                      suggestEnvelopeFromPayee(name);
                    }}
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="field-row">
        <label htmlFor="tx-notes">Notes</label>
        <input id="tx-notes" type="text" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <div className="field-row tag-row">
        <label htmlFor="tx-tag-input">Tags</label>
        <div className="tag-chips">
          {tags.map((tag) => (
            <span className="tag-chip" key={tag}>
              {tag}
              <button type="button" onClick={() => removeTag(tag)} aria-label={`Remove tag ${tag}`}>
                ✕
              </button>
            </span>
          ))}
          <div className="tag-input-wrap" ref={tagFieldRef}>
            <input
              id="tx-tag-input"
              type="text"
              value={tagDraft}
              onChange={(e) => {
                if (e.target.value.endsWith(',')) {
                  setTagDraft(e.target.value.slice(0, -1));
                  addTagFromDraft();
                } else {
                  setTagDraft(e.target.value);
                }
                setTagSuggestOpen(true);
              }}
              onFocus={() => setTagSuggestOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTagFromDraft();
                } else if (e.key === 'Escape') {
                  setTagSuggestOpen(false);
                }
              }}
              onBlur={addTagFromDraft}
              placeholder="Add a tag, press Enter"
              autoComplete="off"
              role="combobox"
              aria-expanded={tagSuggestOpen && tagSuggestions.length > 0}
              aria-autocomplete="list"
            />
            {tagSuggestOpen && tagSuggestions.length > 0 && (
              <ul className="typeahead-suggestions" role="listbox">
                {tagSuggestions.map((tag) => (
                  <li key={tag}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      // preventDefault keeps the input from blurring before this click
                      // registers — without it, the outside-click handler above (or a
                      // plain blur) would close the list first and swallow the tap.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => addTag(tag)}
                    >
                      {tag}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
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

      {error && <p className="form-error">{error}</p>}

      <div className="field-row">
        <button type="submit">{editing ? 'Save changes' : 'Add transaction'}</button>
        {editing && (
          <button type="button" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
