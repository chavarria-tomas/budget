import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../core/db';
import { currentPeriod, shiftPeriod, shiftDays, todayISO } from '../../core/period';
import { getDefaultCurrency } from '../../core/settings/currencyPreference';
import { computeNetWorthSeries } from '../reports/netWorth';
import { computeSpendingTreemap } from '../reports/treemap';
import { computeEnvelopesForPeriod } from '../envelopes/rollover';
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
  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const defaultCurrency = useLiveQuery(() => getDefaultCurrency(db), []);

  const netWorthSeries = computeNetWorthSeries(transactions ?? [], snapshots ?? []);
  const netWorth = netWorthSeries.at(-1)?.netWorth ?? 0;
  const netWorthSparkline = netWorthSeries.slice(-10).map((p) => p.netWorth);
  const debitBalance = netWorthSeries.at(-1)?.debitBalance ?? 0;
  const debitSparkline = netWorthSeries.slice(-10).map((p) => p.debitBalance);
  const pendingIncoming = netWorthSeries.at(-1)?.pendingIncoming ?? 0;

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

  const today = todayISO();
  const sevenDaysAgo = shiftDays(today, -6);
  let weeklyActivity = 0;
  for (const tx of transactions ?? []) {
    if (tx.isTransfer || tx.amountUsd === null || tx.amountUsd >= 0) continue;
    if (tx.date < sevenDaysAgo || tx.date > today) continue;
    weeklyActivity += -tx.amountUsd;
  }

  const thisPeriodTransactions = (transactions ?? []).filter((t) => t.date.startsWith(thisPeriod));
  const biggestCategory = computeSpendingTreemap(thisPeriodTransactions, categoryNameById)[0];
  const biggestCategoryId = biggestCategory
    ? [...categoryNameById.entries()].find(([, name]) => name === biggestCategory.name)?.[0]
    : undefined;

  const envelopesThisPeriod = computeEnvelopesForPeriod(envelopes ?? [], transactions ?? [], thisPeriod);
  const totalBudgeted = envelopesThisPeriod.reduce((sum, e) => sum + e.envelope.budgeted, 0);
  const totalSpent = envelopesThisPeriod.reduce((sum, e) => sum + e.spent, 0);
  const budgetUsedRatio = totalBudgeted > 0 ? Math.min(1, Math.max(0, totalSpent / totalBudgeted)) : 0;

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

      {showForm && defaultCurrency && (
        <TransactionForm
          editing={editing}
          categoryNameById={categoryNameById}
          onDone={handleDone}
          defaultCurrency={defaultCurrency}
        />
      )}

      {!showForm && (
        <button type="button" className="fab" onClick={() => setShowForm(true)} aria-label="Add transaction">
          +
        </button>
      )}

      <div className="tile-row">
        <Link className="tile" to="/accounts">
          <div className="label">Debit balance</div>
          <div className="sub">day-to-day</div>
          <div className="value tabular">{money(debitBalance)}</div>
          {pendingIncoming > 0 && <div className="hint">+{money(pendingIncoming)} pending</div>}
          <Sparkline values={debitSparkline} width={120} height={28} />
        </Link>
        <Link className="tile" to="/reports">
          <div className="label">Net worth</div>
          <div className="sub">big picture</div>
          <div className="value tabular">{money(netWorth)}</div>
          <Sparkline values={netWorthSparkline} width={120} height={28} />
        </Link>
        <Link className="tile" to="/transactions">
          <div className="label">Spent this month</div>
          <div className="value tabular amount-negative">{money(spentThisMonth)}</div>
          <Sparkline values={monthlySpendTrend} width={120} height={28} />
        </Link>
        <Link className="tile" to="/transactions">
          <div className="label">This week's activity</div>
          <div className="value tabular amount-negative">{money(weeklyActivity)}</div>
          <div className="sub">trailing 7 days</div>
        </Link>
        <Link className="tile" to={biggestCategoryId ? `/envelopes/${biggestCategoryId}` : '/reports'}>
          <div className="label">Biggest category this month</div>
          {biggestCategory ? (
            <>
              <div className="value">{biggestCategory.name}</div>
              <div className="sub tabular">{money(-biggestCategory.value)}</div>
            </>
          ) : (
            <div className="value">—</div>
          )}
        </Link>
      </div>

      <div className="tile-row">
        <Link className="tile budget-used-tile" to="/envelopes">
          <div className="label">Budgeted this month</div>
          <div className="top-line">
            <span className="tabular">{money(totalSpent)} used</span>
            <span className="tabular">of {money(totalBudgeted)}</span>
          </div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{
                width: `${budgetUsedRatio * 100}%`,
                background: budgetUsedRatio > 1 ? 'var(--negative)' : 'var(--positive)',
              }}
            />
          </div>
        </Link>
      </div>

      <div className="dash-grid">
        <div>
          <h2>Envelopes</h2>
          <EnvelopeList
            computed={envelopesThisPeriod}
            categories={categories ?? []}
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
