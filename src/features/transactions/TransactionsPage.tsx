import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { currentPeriod } from '../../core/period';
import { getDefaultCurrency } from '../../core/settings/currencyPreference';
import { listEnvelopeSeries } from '../envelopes/api';
import TransactionForm from './TransactionForm';
import TransactionList from './TransactionList';
import TransactionFilters from './TransactionFilters';
import { filterTransactions, EMPTY_FILTERS, type TransactionFilterState, type EnvelopeInfo } from './filterTransactions';
import type { Transaction } from './types';

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

export default function TransactionsPage() {
  const [editing, setEditing] = useState<Transaction | undefined>(undefined);
  const [showForm, setShowForm] = useState(false);
  const [filters, setFilters] = useState<TransactionFilterState>(EMPTY_FILTERS);

  const transactions = useLiveQuery(
    () => db.transactions.orderBy('date').reverse().toArray(),
    [],
    [],
  );
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const envelopeSeries = useLiveQuery(() => listEnvelopeSeries(db), [], []);
  const envelopeNameBySeriesId = new Map(envelopeSeries.map((e) => [e.seriesId, e.name]));
  const envelopeInfoBySeriesId = new Map<string, EnvelopeInfo>(
    envelopeSeries.map((e) => [e.seriesId, { name: e.name, categoryId: e.categoryId }]),
  );
  const defaultCurrency = useLiveQuery(() => getDefaultCurrency(db), []);

  const thisPeriod = currentPeriod();
  let debitBalance = 0;
  let spentThisMonth = 0;
  let incomeThisMonth = 0;
  for (const tx of transactions ?? []) {
    if (tx.amountUsd === null) continue;
    debitBalance += tx.amountUsd;
    if (tx.isTransfer || !tx.date.startsWith(thisPeriod)) continue;
    if (tx.amountUsd < 0) spentThisMonth += -tx.amountUsd;
    else incomeThisMonth += tx.amountUsd;
  }

  const filtered = filterTransactions(transactions ?? [], filters, envelopeInfoBySeriesId);
  const allTags = [...new Set((transactions ?? []).flatMap((t) => t.tags ?? []))].sort();

  function handleEdit(tx: Transaction) {
    setEditing(tx);
    setShowForm(true);
  }

  function handleDone() {
    setEditing(undefined);
    setShowForm(false);
  }

  return (
    <div>
      <h1>Transactions</h1>

      <div className="summary-bar">
        <div>
          <div className="stat-label">Debit balance</div>
          <div className="stat-value tabular">{money(debitBalance)}</div>
        </div>
        <div>
          <div className="stat-label">Spent this month</div>
          <div className="stat-value tabular amount-negative">{money(spentThisMonth)}</div>
        </div>
        <div>
          <div className="stat-label">Income this month</div>
          <div className="stat-value tabular amount-positive">{money(incomeThisMonth)}</div>
        </div>
      </div>

      {showForm && defaultCurrency && (
        <TransactionForm
          editing={editing}
          envelopeNameBySeriesId={envelopeNameBySeriesId}
          onDone={handleDone}
          defaultCurrency={defaultCurrency}
        />
      )}

      <TransactionFilters value={filters} onChange={setFilters} categories={categories ?? []} tags={allTags} />

      <TransactionList transactions={filtered} envelopeNameBySeriesId={envelopeNameBySeriesId} onEdit={handleEdit} />

      {!showForm && (
        <button type="button" className="fab" onClick={() => setShowForm(true)} aria-label="Add transaction">
          +
        </button>
      )}
    </div>
  );
}
