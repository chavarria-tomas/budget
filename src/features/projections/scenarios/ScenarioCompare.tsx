import { useState } from 'react';
import type { Scenario } from './types';
import { deleteScenario, moveScenarioInOrder } from './api';
import { db } from '../../../core/db';
import { computeScenarioLongevity } from '../longevity';
import ConfirmDialog from '../../../ui/ConfirmDialog';
import InfoTooltip from '../../../ui/InfoTooltip';

interface ScenarioCompareProps {
  scenarios: Scenario[];
  currentPortfolio: number;
  defaultAnnualSpend: number;
  defaultEndDate?: string;
  defaultAssumedAnnualReturn: number;
  defaultReturnVolatility: number;
  onEdit: (scenario: Scenario) => void;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

// Not a real saved Scenario — an all-defaults stand-in so "your actual current
// settings" is just the first row of the same table instead of a separate display.
const BASELINE_ID = '__baseline__';
const BASELINE_SCENARIO: Scenario = { id: BASELINE_ID, name: 'Current' };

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
  defaultAnnualSpend,
  defaultEndDate,
  defaultAssumedAnnualReturn,
  defaultReturnVolatility,
  onEdit,
}: ScenarioCompareProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | undefined>(undefined);

  const ordered = scenarios.slice().sort(compareBySortOrder);
  const orderedIds = ordered.map((s) => s.id);
  const allScenarios = [BASELINE_SCENARIO, ...ordered];
  const rows = allScenarios.map((s) =>
    computeScenarioLongevity(
      s,
      currentPortfolio,
      defaultAnnualSpend,
      defaultEndDate,
      defaultAssumedAnnualReturn,
      defaultReturnVolatility,
    ),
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
          <th>End date</th>
          <th>Withdrawal rate</th>
          <th>Annual spend</th>
          <th>Projected balance</th>
          <th>Likelihood</th>
          <th>Median balance</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const isBaseline = r.scenario.id === BASELINE_ID;
          const index = isBaseline ? -1 : orderedIds.indexOf(r.scenario.id);
          const hasCustomReturnOrVolatility =
            r.scenario.assumedAnnualReturn !== undefined || r.scenario.returnVolatility !== undefined;
          return (
            <tr key={r.scenario.id} className={isBaseline ? 'scenario-baseline-row' : undefined}>
              <td>
                {!isBaseline && (
                  <span className="move-buttons">
                    <button
                      type="button"
                      aria-label="Move up"
                      disabled={index === 0}
                      onClick={() => moveScenarioInOrder(db, r.scenario.id, 'up', orderedIds)}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      aria-label="Move down"
                      disabled={index === orderedIds.length - 1}
                      onClick={() => moveScenarioInOrder(db, r.scenario.id, 'down', orderedIds)}
                    >
                      ▼
                    </button>
                  </span>
                )}
              </td>
              <td>
                <strong>{r.scenario.name}</strong>
                {isBaseline && <InfoTooltip text="Your real spending and the settings above — not a saved scenario." />}
                {hasCustomReturnOrVolatility && (
                  <InfoTooltip
                    text={`Custom assumed return ${(r.resolvedAssumedAnnualReturn * 100).toFixed(1)}% / volatility ${(r.resolvedReturnVolatility * 100).toFixed(1)}% for this scenario.`}
                  />
                )}
              </td>
              <td>{r.resolvedEndDate || '—'}</td>
              <td>{(r.resolvedWithdrawalRate * 100).toFixed(1)}%</td>
              <td>{money(r.resolvedAnnualSpend)}</td>
              {r.projection ? (
                <>
                  <td>{money(r.projection.deterministicEndingBalance)}</td>
                  <td>
                    {(r.projection.successProbability * 100).toFixed(0)}%
                    {r.projection.averageFailureDate && (
                      <span className="hint">
                        {' '}
                        (avg. failure: {r.projection.averageFailureDate})
                      </span>
                    )}
                  </td>
                  <td>{money(r.projection.medianEndingBalance)}</td>
                </>
              ) : (
                <td colSpan={3} className="hint">
                  Set an end date (above or on this scenario) to see a projection.
                </td>
              )}
              <td>
                {!isBaseline && (
                  <>
                    <button type="button" onClick={() => onEdit(r.scenario)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDelete({ id: r.scenario.id, label: r.scenario.name });
                      }}
                    >
                      Delete
                    </button>
                  </>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
    {scenarios.length === 0 && (
      <p className="hint">Add a scenario below to compare a what-if against your current settings above.</p>
    )}
    </>
  );
}
