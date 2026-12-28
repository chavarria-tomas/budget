import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../core/db';
import { currentPeriod, shiftPeriod } from '../../core/period';
import { computeNetWorthSeries } from '../reports/netWorth';
import { computeEnvelopesForPeriod } from '../envelopes/rollover';
import { previewUpcoming } from '../recurring/scheduler';
import EnvelopeList from '../envelopes/EnvelopeList';
import TransactionList from '../transactions/TransactionList';
import TransactionForm from '../transactions/TransactionForm';
import Sparkline from '../../ui/Sparkline';
import type { Transaction } from '../transactions/types';

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

export default function OverviewPage() {
  const [editing, setEditing] = useState<Transaction | undefined>(undefined);
  const [showForm, setShowForm] = useState(false);

  const transactions = useLiveQuery(() => db.transactions.orderBy('date').reverse().toArray(), [], []);
  const snapshots = useLiveQuery(() => db.balanceSnapshots.toArray(), [], []);
  const envelopes = useLiveQuery(() => db.envelopes.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const rules = useLiveQuery(() => db.recurringRules.toArray(), [], []);
  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));

  const netWorthSeries = computeNetWorthSeries(transactions ?? [], snapshots ?? []);
  const netWorth = netWorthSeries.at(-1)?.netWorth ?? 0;
  const netWorthSparkline = netWorthSeries.slice(-10).map((p) => p.netWorth);
  const debitBalance = netWorthSeries.at(-1)?.debitBalance ?? 0;
  const debitSparkline = netWorthSeries.slice(-10).map((p) => p.debitBalance);

  const thisPeriod = currentPeriod();
  const monthlySpendTrend = Array.from({ length: 6 }, (_, i) => shiftPeriod(thisPeriod, i - 5)).map((period) => {
    let total = 0;
    for (const tx of transactions ?? []) {
      if (tx.isTransfer || !tx.date.startsWith(period) || tx.amountUsd === null || tx.amountUsd >= 0) continue;
      total += -tx.amountUsd;
    }
    return total;
  });
  const spentThisMonth = monthlySpendTrend.at(-1) ?? 0;

  const nextBill = (rules ?? [])
    .filter((r) => r.active)
    .map((r) => ({ rule: r, date: previewUpcoming(r, 1)[0] }))
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  const envelopesThisPeriod = computeEnvelopesForPeriod(envelopes ?? [], transactions ?? [], thisPeriod);
  const recentTransactions = (transactions ?? []).slice(0, 5);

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
      <h1>Overview</h1>

      {showForm && <TransactionForm editing={editing} categoryNameById={categoryNameById} onDone={handleDone} />}

      {!showForm && (
        <button type="button" className="fab" onClick={() => setShowForm(true)} aria-label="Add transaction">
          +
        </button>
      )}

      <div className="tile-row">
        <div className="tile">
          <div className="label">Debit balance</div>
          <div className="sub">day-to-day</div>
          <div className="value tabular">{money(debitBalance)}</div>
          <Sparkline values={debitSparkline} width={120} height={28} />
        </div>
        <div className="tile">
          <div className="label">Net worth</div>
          <div className="sub">big picture</div>
          <div className="value tabular">{money(netWorth)}</div>
          <Sparkline values={netWorthSparkline} width={120} height={28} />
        </div>
        <div className="tile">
          <div className="label">Spent this month</div>
          <div className="value tabular amount-negative">{money(spentThisMonth)}</div>
          <Sparkline values={monthlySpendTrend} width={120} height={28} />
        </div>
        <div className="tile">
          <div className="label">Next bill due</div>
          {nextBill ? (
            <>
              <div className="value">{nextBill.date}</div>
              <div className="sub">
                {nextBill.rule.payee ?? categoryNameById.get(nextBill.rule.categoryId) ?? 'Recurring'} ·{' '}
                {money(nextBill.rule.amountOriginal)}
              </div>
            </>
          ) : (
            <div className="value">—</div>
          )}
        </div>
      </div>

      <div className="dash-grid">
        <div>
          <h2>Envelopes</h2>
          <EnvelopeList
            computed={envelopesThisPeriod}
            categoryNameById={categoryNameById}
            spentHistoryByCategoryId={new Map()}
            readOnly
          />
          <p>
            <Link to="/envelopes">Manage envelopes →</Link>
          </p>
        </div>

        <div>
          <h2>Recent activity</h2>
          <TransactionList transactions={recentTransactions} categoryNameById={categoryNameById} onEdit={handleEdit} />
          <p>
            <Link to="/transactions">All transactions →</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
