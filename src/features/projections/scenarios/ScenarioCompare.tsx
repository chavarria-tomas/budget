import { useState } from 'react';
import type { Scenario } from './types';
import { deleteScenario, moveScenarioInOrder } from './api';
import { db } from '../../../core/db';
import { computeScenarioProjection } from '../retirement';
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

// Unset until the user first reorders, so this falls back to alphabetical until then
// rather than an arbitrary/undefined order — mirrors EnvelopeList's compareBySortOrder.
function compareBySortOrder(a: Scenario, b: Scenario): number {
  const oa = a.sortOrder;
  const ob = b.sortOrder;
  if (oa !== undefined && ob !== undefined) return oa - ob;
  if (oa !== undefined) return -1;
  if (ob !== undefined) return 1;
  return a.name.localeCompare(b.name);
}

export default function ScenarioCompare({
  scenarios,
  currentPortfolio,
  annualBurnRate,
  assumedAnnualReturn,
  onEdit,
}: ScenarioCompareProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | undefined>(undefined);

  if (scenarios.length === 0) {
    return <p>No saved scenarios yet — add one below to compare what-ifs side by side.</p>;
  }

  const ordered = scenarios.slice().sort(compareBySortOrder);
  const orderedIds = ordered.map((s) => s.id);
  const projections = ordered.map((s) =>
    computeScenarioProjection(s, currentPortfolio, annualBurnRate, assumedAnnualReturn),
  );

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
          <th></th>
          <th>Scenario</th>
          <th>Retirement date</th>
          <th>Withdrawal rate</th>
          <th>Projected portfolio</th>
          <th>Annual withdrawal</th>
          <th>Annual burn rate</th>
          <th>Surplus / shortfall</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {projections.map((p, index) => (
          <tr key={p.scenario.id}>
            <td>
              <span className="move-buttons">
                <button
                  type="button"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => moveScenarioInOrder(db, p.scenario.id, 'up', orderedIds)}
                >
                  ▲
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={index === projections.length - 1}
                  onClick={() => moveScenarioInOrder(db, p.scenario.id, 'down', orderedIds)}
                >
                  ▼
                </button>
              </span>
            </td>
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
