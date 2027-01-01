import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID } from '../accounts/constants';
import { latestBalanceSnapshot } from '../accounts/api';
import { computeAnnualBurnRate, computeCoastFire } from './retirement';
import { computeLongevityProjection } from './longevity';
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
  const longevity = deathDate
    ? computeLongevityProjection(
        currentPortfolio,
        annualBurnRate,
        assumptions.assumedAnnualReturn,
        assumptions.returnVolatility,
        deathDate,
      )
    : null;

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
        Estimate how your portfolio holds up against a specific end date — a fixed-return projection plus the odds
        of not running out of money first, given a spread of possible annual returns.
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
      {longevity && (
        <>
          <ul className="coast-fire-list">
            <li>
              <strong>Projected balance by {deathDate}:</strong> {money(longevity.deterministicEndingBalance)} at a
              steady {(assumptions.assumedAnnualReturn * 100).toFixed(1)}%/yr return
            </li>
            <li>
              <strong>Likelihood you don't run out first:</strong> {(longevity.successProbability * 100).toFixed(0)}%
              <InfoTooltip text="Share of 1,000 simulated return paths — each year's return drawn from the assumed average with the volatility set above — that still had money left at the end date." />
              {' '}
              (median outcome across those simulations: {money(longevity.medianEndingBalance)})
            </li>
          </ul>
          <p className="hint">
            That's a {(longevity.withdrawalRate * 100).toFixed(1)}% annual withdrawal rate over{' '}
            {Math.round(longevity.yearsRemaining)} years. The projected balance above assumes a flat{' '}
            {(assumptions.assumedAnnualReturn * 100).toFixed(1)}%/yr every single year; the likelihood instead comes
            from 1,000 runs where returns swing ±{(assumptions.returnVolatility * 100).toFixed(0)}% around that
            average, and a balance that reaches $0 stays there even if the market recovers afterward. Over a horizon
            this long, the withdrawal rate and that volatility end up mattering more than the average return itself —
            the biggest levers are spending less (try "Test annual spend" above), picking a nearer end date, or
            starting with more saved.
          </p>
        </>
      )}

      <h2>What-if scenarios</h2>
      <p className="hint">
        Compare several Longevity projections side by side — each scenario can override the annual spend, end date,
        assumed return, or volatility above; leave a field blank on a scenario to use the value set above for it.
      </p>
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
