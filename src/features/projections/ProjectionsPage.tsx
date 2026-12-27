import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';
import { latestBalanceSnapshot } from '../accounts/api';
import { computeAnnualBurnRate, computeCoastFire, DEFAULT_ASSUMED_ANNUAL_RETURN } from './retirement';
import ScenarioForm from './scenarios/ScenarioForm';
import ScenarioCompare from './scenarios/ScenarioCompare';
import type { Scenario } from './scenarios/types';

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

export default function ProjectionsPage() {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Scenario | undefined>(undefined);

  const stocksSnapshot = useLiveQuery(() => latestBalanceSnapshot(db, STOCKS_ACCOUNT_ID), []);
  const k401Snapshot = useLiveQuery(() => latestBalanceSnapshot(db, ACCOUNT_401K_ID), []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const scenarios = useLiveQuery(() => db.scenarios.toArray(), [], []);

  const currentPortfolio = (stocksSnapshot?.balanceUsd ?? 0) + (k401Snapshot?.balanceUsd ?? 0);
  const annualBurnRate = computeAnnualBurnRate(transactions ?? []);
  const preserveCapital = computeCoastFire(currentPortfolio, annualBurnRate, 0.03);
  const spendDown = computeCoastFire(currentPortfolio, annualBurnRate, 0.05);

  function handleEdit(scenario: Scenario) {
    setEditing(scenario);
    setShowForm(true);
  }

  function handleDone() {
    setEditing(undefined);
    setShowForm(false);
  }

  return (
    <div>
      <h1>Projections</h1>

      <div className="projection-summary">
        <div>
          <span className="hint">Current Stocks + 401k</span>
          <div className="projection-figure">{money(currentPortfolio)}</div>
        </div>
        <div>
          <span className="hint">Est. annual spending (trailing 12mo, annualized)</span>
          <div className="projection-figure">{money(annualBurnRate)}</div>
        </div>
      </div>

      <h2>Coast-FIRE</h2>
      <p className="hint">
        When would your current portfolio alone — growing at an assumed {(DEFAULT_ASSUMED_ANNUAL_RETURN * 100).toFixed(0)}%/yr,
        with no further contributions — cover your current spending at each withdrawal rate?
      </p>
      <ul className="coast-fire-list">
        <li>
          <strong>Preserve capital (3%):</strong>{' '}
          {preserveCapital.alreadyThere
            ? 'Already there'
            : preserveCapital.coastFireDate
              ? `${preserveCapital.coastFireDate} (~${preserveCapital.yearsToCoastFire!.toFixed(1)} years)`
              : 'Not reachable with the current portfolio'}
        </li>
        <li>
          <strong>Spend down (5%):</strong>{' '}
          {spendDown.alreadyThere
            ? 'Already there'
            : spendDown.coastFireDate
              ? `${spendDown.coastFireDate} (~${spendDown.yearsToCoastFire!.toFixed(1)} years)`
              : 'Not reachable with the current portfolio'}
        </li>
      </ul>

      <h2>What-if scenarios</h2>
      <ScenarioCompare
        scenarios={scenarios ?? []}
        currentPortfolio={currentPortfolio}
        annualBurnRate={annualBurnRate}
        onEdit={handleEdit}
      />

      {showForm ? (
        <ScenarioForm editing={editing} onDone={handleDone} />
      ) : (
        <button type="button" onClick={() => setShowForm(true)}>
          Add scenario
        </button>
      )}
    </div>
  );
}
