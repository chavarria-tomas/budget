import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { currentPeriod } from '../../core/period';
import { listEnvelopeSeries } from '../envelopes/api';
import { computeNetWorthSeries } from './netWorth';
import { computeSpendingTreemap, computeSpendingByTag } from './treemap';
import { computeCategoryFlowSankey } from './sankey';
import NetWorthChart from './NetWorthChart';
import SpendingTreemap from './SpendingTreemap';
import CategoryFlowSankey from './CategoryFlowSankey';
import type { Transaction } from '../transactions/types';

type RangeOption = 'month' | 'year' | 'all';

function filterByRange(transactions: Transaction[], range: RangeOption): Transaction[] {
  if (range === 'all') return transactions;
  const prefix = range === 'month' ? currentPeriod() : currentPeriod().slice(0, 4);
  return transactions.filter((t) => t.date.startsWith(prefix));
}

export default function ReportsPage() {
  const [range, setRange] = useState<RangeOption>('month');
  const [selectedTag, setSelectedTag] = useState('');

  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const snapshots = useLiveQuery(() => db.balanceSnapshots.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const envelopeSeries = useLiveQuery(() => listEnvelopeSeries(db), [], []);

  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const accountNameById = new Map((accounts ?? []).map((a) => [a.id, a.name]));
  const categoryIdBySeriesId = new Map(envelopeSeries.map((e) => [e.seriesId, e.categoryId]));

  const netWorthSeries = computeNetWorthSeries(transactions ?? [], snapshots ?? []);
  const scopedTransactions = filterByRange(transactions ?? [], range);
  const treemapData = computeSpendingTreemap(scopedTransactions, categoryNameById, categoryIdBySeriesId);
  const sankeyData = computeCategoryFlowSankey(scopedTransactions, categoryNameById, accountNameById, categoryIdBySeriesId);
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

      <h2>Spending by category</h2>
      <SpendingTreemap data={treemapData} />

      <h2>Money flow</h2>
      <CategoryFlowSankey data={sankeyData} />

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
