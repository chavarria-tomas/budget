import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';
import { latestBalanceSnapshot } from '../accounts/api';
import { computeAnnualBurnRate, computeCoastFire } from './retirement';
import { getProjectionAssumptions, DEFAULT_ASSUMPTIONS } from './assumptions';
import AssumptionsPanel from './AssumptionsPanel';
import ScenarioForm from './scenarios/ScenarioForm';
import ScenarioCompare from './scenarios/ScenarioCompare';
import type { Scenario } from './scenarios/types';
import InfoTooltip from '../../ui/InfoTooltip';

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

export default function ProjectionsPage() {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Scenario | undefined>(undefined);
  // An empty string means "use the calculated burn rate" — not persisted, since this is
  // a transient what-if, not a saved assumption.
  const [testAnnualSpend, setTestAnnualSpend] = useState('');
  const [deathDate, setDeathDate] = useState('');

  const stocksSnapshot = useLiveQuery(() => latestBalanceSnapshot(db, STOCKS_ACCOUNT_ID), []);
  const k401Snapshot = useLiveQuery(() => latestBalanceSnapshot(db, ACCOUNT_401K_ID), []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const scenarios = useLiveQuery(() => db.scenarios.toArray(), [], []);
  const assumptions = useLiveQuery(() => getProjectionAssumptions(db), []) ?? DEFAULT_ASSUMPTIONS;

  const currentPortfolio = (stocksSnapshot?.balanceUsd ?? 0) + (k401Snapshot?.balanceUsd ?? 0);
  const calculatedAnnualBurnRate = computeAnnualBurnRate(
    transactions ?? [],
    undefined,
    assumptions.burnRateTrailingMonths,
  );
  const isTesting = testAnnualSpend.trim() !== '' && Number.isFinite(Number(testAnnualSpend));
  const annualBurnRate = isTesting ? Number(testAnnualSpend) : calculatedAnnualBurnRate;
  const preserveCapital = computeCoastFire(
    currentPortfolio,
    annualBurnRate,
    assumptions.preserveCapitalRate,
    assumptions.assumedAnnualReturn,
  );
  const spendDown = computeCoastFire(
    currentPortfolio,
    annualBurnRate,
    assumptions.spendDownRate,
    assumptions.assumedAnnualReturn,
  );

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

      <AssumptionsPanel assumptions={assumptions} />

      <div className="projection-summary">
        <div>
          <span className="hint">Current Stocks + 401k</span>
          <div className="projection-figure">{money(currentPortfolio)}</div>
        </div>
        <div>
          <span className="hint">
            Est. annual spending (trailing {assumptions.burnRateTrailingMonths}mo, annualized)
          </span>
          <div className="projection-figure">{money(calculatedAnnualBurnRate)}</div>
        </div>
      </div>

      <div className="field-row">
        <label htmlFor="test-annual-spend">
          Test annual spend
          <InfoTooltip text="Override the calculated annual spending below to see how Coast-FIRE and your what-if scenarios would change at a different spending level. Doesn't affect your actual data." />
        </label>
        <input
          id="test-annual-spend"
          type="number"
          step="100"
          min="0"
          value={testAnnualSpend}
          onChange={(e) => setTestAnnualSpend(e.target.value)}
          placeholder={String(Math.round(calculatedAnnualBurnRate))}
        />
        <button type="button" onClick={() => setTestAnnualSpend('')} disabled={testAnnualSpend === ''}>
          Reset to calculated
        </button>
        {isTesting && <span className="badge badge-warn">testing {money(annualBurnRate)}/yr</span>}
      </div>

      <h2>Coast-FIRE</h2>
      <p className="hint">
        When would your current portfolio alone — growing at an assumed{' '}
        {(assumptions.assumedAnnualReturn * 100).toFixed(1)}%/yr, with no further contributions — cover your current
        spending at each withdrawal rate?
      </p>
      <ul className="coast-fire-list">
        <li>
          <strong>Preserve capital ({(assumptions.preserveCapitalRate * 100).toFixed(1)}%):</strong>{' '}
          {preserveCapital.alreadyThere
            ? 'Already there'
            : preserveCapital.coastFireDate
              ? `${preserveCapital.coastFireDate} (~${preserveCapital.yearsToCoastFire!.toFixed(1)} years)`
              : 'Not reachable with the current portfolio'}
        </li>
        <li>
          <strong>Spend down ({(assumptions.spendDownRate * 100).toFixed(1)}%):</strong>{' '}
          {spendDown.alreadyThere
            ? 'Already there'
            : spendDown.coastFireDate
              ? `${spendDown.coastFireDate} (~${spendDown.yearsToCoastFire!.toFixed(1)} years)`
              : 'Not reachable with the current portfolio'}
        </li>
      </ul>

      <h2>Longevity</h2>
      <p className="hint">
        Estimate how your portfolio holds up against an end date: a fixed-return projection, plus the odds of not
        running out first from 1,000 simulated paths with some return variance built in. The "Current" row below
        uses your real spending and the settings above; add more rows to compare what-ifs — each can override the
        annual spend (or a withdrawal rate instead), end date, assumed return, or volatility, leaving any field
        blank to inherit the row above. A depleted portfolio never recovers even if the market does, so over a long
        horizon the withdrawal rate and volatility end up mattering more than the average return itself.
      </p>
      <div className="field-row">
        <label htmlFor="death-date">
          Estimated end date
          <InfoTooltip text="A planning horizon, not a prediction — e.g. a rough life expectancy. Used to project how long the current portfolio and spending rate would need to last." />
        </label>
        <input id="death-date" type="date" value={deathDate} onChange={(e) => setDeathDate(e.target.value)} />
        {deathDate && (
          <button type="button" onClick={() => setDeathDate('')}>
            Clear
          </button>
        )}
      </div>

      <ScenarioCompare
        scenarios={scenarios ?? []}
        currentPortfolio={currentPortfolio}
        defaultAnnualSpend={annualBurnRate}
        defaultEndDate={deathDate || undefined}
        defaultAssumedAnnualReturn={assumptions.assumedAnnualReturn}
        defaultReturnVolatility={assumptions.returnVolatility}
        onEdit={handleEdit}
      />

      {showForm ? (
        <ScenarioForm
          editing={editing}
          defaultAnnualSpend={annualBurnRate}
          defaultEndDate={deathDate || undefined}
          defaultAssumedAnnualReturn={assumptions.assumedAnnualReturn}
          defaultReturnVolatility={assumptions.returnVolatility}
          preserveCapitalRate={assumptions.preserveCapitalRate}
          spendDownRate={assumptions.spendDownRate}
          onDone={handleDone}
        />
      ) : (
        <button type="button" onClick={() => setShowForm(true)}>
          Add scenario
        </button>
      )}
    </div>
  );
}
