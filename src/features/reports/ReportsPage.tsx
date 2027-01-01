import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { currentPeriod } from '../../core/period';
import { listEnvelopeSeries } from '../envelopes/api';
import { computeNetWorthSeries } from './netWorth';
import { computeSpendingTreemap, computeSpendingByTag, computeSpendingByPayee, computeSpendingByEnvelope } from './treemap';
import { computeCategoryFlowSankey } from './sankey';
import { computeSpendingVsBudget } from './budgetVsActual';
import { computeBudgetAllocation } from './budgetAllocation';
import { computeMonthlyTotals } from './monthlyTotals';
import NetWorthChart from './NetWorthChart';
import SpendingTreemap from './SpendingTreemap';
import CategoryFlowSankey from './CategoryFlowSankey';
import SpendingVsBudgetChart from './SpendingVsBudgetChart';
import SpendingByMonthChart from './SpendingByMonthChart';
import IncomeVsSpendingChart from './IncomeVsSpendingChart';
import type { Transaction } from '../transactions/types';
import type { Envelope } from '../envelopes/types';

type RangeOption = 'month' | 'year' | 'all';
type CategoryView = 'category' | 'envelope';

function rangePrefix(range: RangeOption): string | null {
  if (range === 'all') return null;
  return range === 'month' ? currentPeriod() : currentPeriod().slice(0, 4);
}

function filterByRange(transactions: Transaction[], range: RangeOption): Transaction[] {
  const prefix = rangePrefix(range);
  return prefix === null ? transactions : transactions.filter((t) => t.date.startsWith(prefix));
}

function filterEnvelopesByRange(envelopes: Envelope[], range: RangeOption): Envelope[] {
  const prefix = rangePrefix(range);
  return prefix === null ? envelopes : envelopes.filter((e) => e.period.startsWith(prefix));
}

export default function ReportsPage() {
  const [range, setRange] = useState<RangeOption>('month');
  const [categoryView, setCategoryView] = useState<CategoryView>('category');
  const [selectedTag, setSelectedTag] = useState('');

  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const snapshots = useLiveQuery(() => db.balanceSnapshots.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const envelopes = useLiveQuery(() => db.envelopes.toArray(), [], []);
  const envelopeSeries = useLiveQuery(() => listEnvelopeSeries(db), [], []);

  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const accountNameById = new Map((accounts ?? []).map((a) => [a.id, a.name]));
  const categoryIdBySeriesId = new Map(envelopeSeries.map((e) => [e.seriesId, e.categoryId]));
  const envelopeNameBySeriesId = new Map(envelopeSeries.map((e) => [e.seriesId, e.name]));

  const netWorthSeries = computeNetWorthSeries(transactions ?? [], snapshots ?? []);
  const scopedTransactions = filterByRange(transactions ?? [], range);
  const scopedEnvelopes = filterEnvelopesByRange(envelopes ?? [], range);
  const treemapData =
    categoryView === 'category'
      ? computeSpendingTreemap(scopedTransactions, categoryNameById, categoryIdBySeriesId)
      : computeSpendingByEnvelope(scopedTransactions, envelopeNameBySeriesId);
  const sankeyData = computeCategoryFlowSankey(scopedTransactions, categoryNameById, accountNameById, categoryIdBySeriesId);
  const payeeData = computeSpendingByPayee(scopedTransactions);
  const budgetVsActualData = computeSpendingVsBudget(scopedEnvelopes, transactions ?? []);
  const budgetAllocationData = computeBudgetAllocation(scopedEnvelopes);
  const monthlyTotals = computeMonthlyTotals(transactions ?? []);
  const tagTotals = computeSpendingByTag(scopedTransactions);
  const allTags = [...new Set((transactions ?? []).flatMap((t) => t.tags ?? []))].sort();
  const tagScopedTransactions = selectedTag
    ? scopedTransactions.filter((t) => t.tags?.includes(selectedTag))
    : scopedTransactions.filter((t) => t.tags && t.tags.length > 0);
  const tagCategoryBreakdown = computeSpendingTreemap(tagScopedTransactions, categoryNameById, categoryIdBySeriesId);
  const selectedTagTotal = tagTotals.find((t) => t.name === selectedTag)?.value;

  return (
    <div>
      <h1>Reports</h1>

      <h2>Net worth over time</h2>
      <NetWorthChart data={netWorthSeries} />

      <div className="field-row">
        <label htmlFor="report-range">Range</label>
        <select id="report-range" value={range} onChange={(e) => setRange(e.target.value as RangeOption)}>
          <option value="month">This month</option>
          <option value="year">This year</option>
          <option value="all">All time</option>
        </select>
      </div>

      <h2>Spending by {categoryView}</h2>
      <div className="field-row">
        <label htmlFor="report-category-view">Group by</label>
        <select
          id="report-category-view"
          value={categoryView}
          onChange={(e) => setCategoryView(e.target.value as CategoryView)}
        >
          <option value="category">Category</option>
          <option value="envelope">Envelope</option>
        </select>
      </div>
      <SpendingTreemap data={treemapData} />

      <h2>Spending by payee</h2>
      <SpendingTreemap data={payeeData} />

      <h2>Spending vs budget</h2>
      <p className="hint">Budgeted vs. actual spend per envelope for the range selected above.</p>
      <SpendingVsBudgetChart data={budgetVsActualData} />

      <h2>Budget allocation</h2>
      <p className="hint">How budgeted dollars (not actual spend) are split across envelopes for that same range.</p>
      <SpendingTreemap data={budgetAllocationData} />

      <h2>Money flow</h2>
      <CategoryFlowSankey data={sankeyData} />

      <h2>Spending by month</h2>
      <p className="hint">Last 12 months, independent of the range above.</p>
      <SpendingByMonthChart data={monthlyTotals} />

      <h2>Income vs spending</h2>
      <p className="hint">Last 12 months, independent of the range above.</p>
      <IncomeVsSpendingChart data={monthlyTotals} />

      {allTags.length > 0 && (
        <>
          <h2>By tag</h2>
          <div className="field-row">
            <label htmlFor="report-tag">Tag</label>
            <select id="report-tag" value={selectedTag} onChange={(e) => setSelectedTag(e.target.value)}>
              <option value="">All tagged transactions</option>
              {allTags.map((tag) => (
                <option key={tag} value={tag}>
                  #{tag}
                </option>
              ))}
            </select>
            {selectedTag && selectedTagTotal !== undefined && (
              <span className="hint">Total: ${selectedTagTotal.toFixed(2)}</span>
            )}
          </div>
          {selectedTag ? (
            <SpendingTreemap data={tagCategoryBreakdown} />
          ) : (
            <SpendingTreemap data={tagTotals} />
          )}
        </>
      )}
    </div>
  );
}
