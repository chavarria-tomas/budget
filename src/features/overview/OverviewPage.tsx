import { useState, lazy, Suspense } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../core/db';
import { currentPeriod, shiftPeriod, shiftDays, todayISO } from '../../core/period';
import { getDefaultCurrency } from '../../core/settings/currencyPreference';
import { computeNetWorthSeries } from '../reports/netWorth';
import { computeSpendingTreemap } from '../reports/treemap';
import { computeBurndown } from '../reports/burndown';
import { computeEnvelopesForPeriod } from '../envelopes/rollover';
import { getYearlyGoal } from '../yearlyGoal/api';
import { listEnvelopeSeries } from '../envelopes/api';
import EnvelopeList from '../envelopes/EnvelopeList';
import TransactionList from '../transactions/TransactionList';
import TransactionForm from '../transactions/TransactionForm';
import Sparkline from '../../ui/Sparkline';
import type { Transaction } from '../transactions/types';

// Lazy: Nivo isn't needed for any core data-entry flow, and Overview (unlike Reports)
// isn't itself behind a route-level lazy boundary — pulling the chart in eagerly here
// would drag the whole charting library into the main bundle for every page load.
const BurndownChart = lazy(() => import('../reports/BurndownChart'));

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

export default function OverviewPage() {
  const [editing, setEditing] = useState<Transaction | undefined>(undefined);
  const [showForm, setShowForm] = useState(false);
  const [burndownView, setBurndownView] = useState<'month' | 'year'>('month');

  const transactions = useLiveQuery(() => db.transactions.orderBy('date').reverse().toArray(), [], []);
  const snapshots = useLiveQuery(() => db.balanceSnapshots.toArray(), [], []);
  const envelopes = useLiveQuery(() => db.envelopes.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const envelopeSeries = useLiveQuery(() => listEnvelopeSeries(db), [], []);
  const envelopeNameBySeriesId = new Map(envelopeSeries.map((e) => [e.seriesId, e.name]));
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

  const categoryIdBySeriesId = new Map(envelopeSeries.map((e) => [e.seriesId, e.categoryId]));
  const thisPeriodTransactions = (transactions ?? []).filter((t) => t.date.startsWith(thisPeriod));
  const biggestCategory = computeSpendingTreemap(thisPeriodTransactions, categoryNameById, categoryIdBySeriesId)[0];

  const envelopesThisPeriod = computeEnvelopesForPeriod(envelopes ?? [], transactions ?? [], thisPeriod);
  const totalBudgeted = envelopesThisPeriod.reduce((sum, e) => sum + e.envelope.budgeted, 0);
  const totalSpent = envelopesThisPeriod.reduce((sum, e) => sum + e.spent, 0);
  const budgetUsedRatio = totalBudgeted > 0 ? Math.min(1, Math.max(0, totalSpent / totalBudgeted)) : 0;

  const thisYear = thisPeriod.slice(0, 4);
  const yearlyGoal = useLiveQuery(() => getYearlyGoal(db, thisYear), [thisYear]);
  const monthEnd = shiftDays(`${shiftPeriod(thisPeriod, 1)}-01`, -1);
  const monthBurndown =
    totalBudgeted > 0
      ? computeBurndown(transactions ?? [], totalBudgeted, `${thisPeriod}-01`, monthEnd, today)
      : undefined;
  const yearlyGoalUsd = yearlyGoal?.targetAmountUsd ?? undefined; // null while fx is still pending
  const yearBurndown = yearlyGoalUsd
    ? computeBurndown(transactions ?? [], yearlyGoalUsd, `${thisYear}-01-01`, `${thisYear}-12-31`, today)
    : undefined;
  const activeBurndown = burndownView === 'month' ? monthBurndown : yearBurndown;
  const activeTarget = burndownView === 'month' ? totalBudgeted : (yearlyGoalUsd ?? 0);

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
          envelopeNameBySeriesId={envelopeNameBySeriesId}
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
        <Link className="tile" to={biggestCategory ? '/envelopes' : '/reports'}>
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

      <div className="burndown-section">
        <div className="burndown-header">
          <h2>Burn-down</h2>
          <div className="view-toggle">
            <button
              type="button"
              className={burndownView === 'month' ? 'active' : undefined}
              onClick={() => setBurndownView('month')}
            >
              Month
            </button>
            <button
              type="button"
              className={burndownView === 'year' ? 'active' : undefined}
              onClick={() => setBurndownView('year')}
            >
              Year
            </button>
          </div>
        </div>

        {!activeBurndown ? (
          burndownView === 'month' ? (
            <p className="hint">
              No budget set for this month yet. <Link to="/envelopes">Add one on the Envelopes page →</Link>
            </p>
          ) : yearlyGoal?.fxStatus === 'pending' ? (
            <p className="hint">
              Your yearly goal's currency conversion is still pending.{' '}
              <Link to="/envelopes">Retry it on the Envelopes page →</Link>
            </p>
          ) : (
            <p className="hint">
              No yearly goal set yet. <Link to="/envelopes">Set one on the Envelopes page →</Link>
            </p>
          )
        ) : (
          <>
            {activeBurndown.isOverPace && (
              <p className="form-error">
                Trending over budget — at this pace you'll spend ~{money(activeBurndown.projectedTotal)} by{' '}
                {burndownView === 'month' ? monthEnd : `${thisYear}-12-31`}, {money(activeBurndown.projectedTotal - activeTarget)}{' '}
                over your {money(activeTarget)} target.
              </p>
            )}
            <Suspense fallback={<p>Loading chart…</p>}>
              <BurndownChart data={activeBurndown} />
            </Suspense>
          </>
        )}
      </div>

      <div className="dash-grid">
        <div>
          <h2>Envelopes</h2>
          <EnvelopeList
            computed={envelopesThisPeriod}
            categories={categories ?? []}
            spentHistoryBySeriesId={new Map()}
            readOnly
          />
          <p>
            <Link to="/envelopes">Manage envelopes →</Link>
          </p>
        </div>

        <div>
          <h2>Recent activity</h2>
          <TransactionList transactions={recentTransactions} envelopeNameBySeriesId={envelopeNameBySeriesId} onEdit={handleEdit} />
          <p>
            <Link to="/transactions">All transactions →</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
