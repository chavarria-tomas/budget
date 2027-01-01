import { useState } from 'react';
import type { Scenario } from './types';
import { deleteScenario } from './api';
import { db } from '../../../core/db';
import { computeScenarioProjection, type ScenarioProjection } from '../retirement';
import ConfirmDialog from '../../../ui/ConfirmDialog';

interface ScenarioCompareProps {
  scenarios: Scenario[];
  currentPortfolio: number;
  annualBurnRate: number;
  assumedAnnualReturn: number;
  onEdit: (scenario: Scenario) => void;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

type SortKey = 'name' | 'retirementDate' | 'withdrawalRate' | 'projectedPortfolio' | 'annualWithdrawal' | 'surplus';

// In table column order — "Annual burn rate" is deliberately not sortable, since it's
// the same value on every row (today's spending), not something that varies per scenario.
const SORT_COLUMNS_BEFORE_BURN: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Scenario' },
  { key: 'retirementDate', label: 'Retirement date' },
  { key: 'withdrawalRate', label: 'Withdrawal rate' },
  { key: 'projectedPortfolio', label: 'Projected portfolio' },
  { key: 'annualWithdrawal', label: 'Annual withdrawal' },
];
const SURPLUS_COLUMN: { key: SortKey; label: string } = { key: 'surplus', label: 'Surplus / shortfall' };

function sortValue(p: ScenarioProjection, key: SortKey): string | number {
  switch (key) {
    case 'name':
      return p.scenario.name;
    case 'retirementDate':
      // Unset means "today" — sorts before any actual future date.
      return p.scenario.retirementDate ?? '';
    case 'withdrawalRate':
      return p.withdrawalRate;
    case 'projectedPortfolio':
      return p.projectedPortfolio;
    case 'annualWithdrawal':
      return p.annualWithdrawal;
    case 'surplus':
      return p.surplus;
  }
}

export default function ScenarioCompare({
  scenarios,
  currentPortfolio,
  annualBurnRate,
  assumedAnnualReturn,
  onEdit,
}: ScenarioCompareProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | undefined>(undefined);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  if (scenarios.length === 0) {
    return <p>No saved scenarios yet — add one below to compare what-ifs side by side.</p>;
  }

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function renderSortHeader(key: SortKey, label: string) {
    return (
      <th key={key}>
        <button type="button" className="sort-th" onClick={() => toggleSort(key)}>
          {label}
          {sortKey === key && <span aria-hidden="true"> {sortDir === 'asc' ? '▲' : '▼'}</span>}
        </button>
      </th>
    );
  }

  const projections = scenarios
    .map((s) => computeScenarioProjection(s, currentPortfolio, annualBurnRate, assumedAnnualReturn))
    .sort((a, b) => {
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      const cmp =
        typeof av === 'string' && typeof bv === 'string' ? av.localeCompare(bv) : (av as number) - (bv as number);
      return sortDir === 'asc' ? cmp : -cmp;
    });

  return (
    <>
    <ConfirmDialog
      open={pendingDelete !== undefined}
      message={`Delete the "${pendingDelete?.label}" scenario? This can't be undone.`}
      onConfirm={() => {
        if (pendingDelete) deleteScenario(db, pendingDelete.id);
        setPendingDelete(undefined);
      }}
      onCancel={() => setPendingDelete(undefined)}
    />
    <table className="scenario-table">
      <thead>
        <tr>
          {SORT_COLUMNS_BEFORE_BURN.map(({ key, label }) => renderSortHeader(key, label))}
          <th>Annual burn rate</th>
          {renderSortHeader(SURPLUS_COLUMN.key, SURPLUS_COLUMN.label)}
          <th></th>
        </tr>
      </thead>
      <tbody>
        {projections.map((p) => (
          <tr key={p.scenario.id}>
            <td>{p.scenario.name}</td>
            <td>{p.scenario.retirementDate ?? 'today'}</td>
            <td>{(p.withdrawalRate * 100).toFixed(1)}%</td>
            <td>{money(p.projectedPortfolio)}</td>
            <td>{money(p.annualWithdrawal)}</td>
            <td>{money(p.annualBurnRate)}</td>
            <td className={p.surplus < 0 ? 'amount-negative' : 'amount-positive'}>{money(p.surplus)}</td>
            <td>
              <button type="button" onClick={() => onEdit(p.scenario)}>
                Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingDelete({ id: p.scenario.id, label: p.scenario.name });
                }}
              >
                Delete
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    </>
  );
}
