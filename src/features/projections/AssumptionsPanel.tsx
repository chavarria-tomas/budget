import { useState } from 'react';
import { db } from '../../core/db';
import { DEFAULT_ASSUMPTIONS, setProjectionAssumptions, type ProjectionAssumptions } from './assumptions';
import InfoTooltip from '../../ui/InfoTooltip';

interface AssumptionsPanelProps {
  assumptions: ProjectionAssumptions;
}

// A stored fraction like 0.07 displayed as a percentage (×100) can pick up IEEE-754
// noise (7.000000000000001) — round to a sane number of decimal places for display.
function asPercentString(fraction: number): string {
  return String(Math.round(fraction * 100_000) / 1000);
}

export default function AssumptionsPanel({ assumptions }: AssumptionsPanelProps) {
  const [assumedAnnualReturn, setAssumedAnnualReturn] = useState(asPercentString(assumptions.assumedAnnualReturn));
  const [preserveCapitalRate, setPreserveCapitalRate] = useState(asPercentString(assumptions.preserveCapitalRate));
  const [spendDownRate, setSpendDownRate] = useState(asPercentString(assumptions.spendDownRate));
  const [burnRateTrailingMonths, setBurnRateTrailingMonths] = useState(String(assumptions.burnRateTrailingMonths));
  const [returnVolatility, setReturnVolatility] = useState(asPercentString(assumptions.returnVolatility));
  const [message, setMessage] = useState<string | null>(null);

  async function handleSave() {
    await setProjectionAssumptions(db, {
      assumedAnnualReturn: (Number(assumedAnnualReturn) || 0) / 100,
      preserveCapitalRate: (Number(preserveCapitalRate) || 0) / 100,
      spendDownRate: (Number(spendDownRate) || 0) / 100,
      burnRateTrailingMonths: Math.max(1, Number(burnRateTrailingMonths) || 1),
      returnVolatility: Math.max(0, Number(returnVolatility) || 0) / 100,
    });
    setMessage('Assumptions saved.');
  }

  return (
    <details className="assumptions-panel">
      <summary>Assumptions</summary>
      <p className="hint">
        These are conservative, standard-practice defaults — not predictions. Adjust any of them to fit your own
        research and risk tolerance; each ⓘ below explains what the value drives.
      </p>
      <div className="field-row">
        <label htmlFor="assume-return">
          Assumed annual return (%)
          <InfoTooltip text="The long-run average market return used to grow your current portfolio forward with no further contributions — e.g. in the Coast-FIRE estimates below. A planning assumption, not a guarantee." />
        </label>
        <input
          id="assume-return"
          type="number"
          step="0.1"
          value={assumedAnnualReturn}
          onChange={(e) => setAssumedAnnualReturn(e.target.value)}
        />
        <button
          type="button"
          className="secondary-link"
          onClick={() => setAssumedAnnualReturn(asPercentString(DEFAULT_ASSUMPTIONS.assumedAnnualReturn))}
        >
          Reset
        </button>
      </div>
      <div className="field-row">
        <label htmlFor="assume-preserve">
          Preserve-capital rate (%)
          <InfoTooltip text="Annual withdrawal rate for the conservative 'preserve capital' strategy — meant to live off investment growth without spending down the principal." />
        </label>
        <input
          id="assume-preserve"
          type="number"
          step="0.1"
          value={preserveCapitalRate}
          onChange={(e) => setPreserveCapitalRate(e.target.value)}
        />
        <button
          type="button"
          className="secondary-link"
          onClick={() => setPreserveCapitalRate(asPercentString(DEFAULT_ASSUMPTIONS.preserveCapitalRate))}
        >
          Reset
        </button>
      </div>
      <div className="field-row">
        <label htmlFor="assume-spenddown">
          Spend-down rate (%)
          <InfoTooltip text="Annual withdrawal rate for the 'spend down' strategy — assumes gradually spending the principal over retirement rather than preserving it indefinitely." />
        </label>
        <input
          id="assume-spenddown"
          type="number"
          step="0.1"
          value={spendDownRate}
          onChange={(e) => setSpendDownRate(e.target.value)}
        />
        <button
          type="button"
          className="secondary-link"
          onClick={() => setSpendDownRate(asPercentString(DEFAULT_ASSUMPTIONS.spendDownRate))}
        >
          Reset
        </button>
      </div>
      <div className="field-row">
        <label htmlFor="assume-window">
          Burn-rate window (months)
          <InfoTooltip text="How many trailing months of spending history to average when estimating your annual spending (burn rate) for these projections." />
        </label>
        <input
          id="assume-window"
          type="number"
          step="1"
          min="1"
          value={burnRateTrailingMonths}
          onChange={(e) => setBurnRateTrailingMonths(e.target.value)}
        />
        <button
          type="button"
          className="secondary-link"
          onClick={() => setBurnRateTrailingMonths(String(DEFAULT_ASSUMPTIONS.burnRateTrailingMonths))}
        >
          Reset
        </button>
      </div>
      <div className="field-row">
        <label htmlFor="assume-volatility">
          Return volatility (%)
          <InfoTooltip text="Annual standard deviation of returns — how much a single year can swing above or below the assumed average. Drives the spread of outcomes in the Longevity section's likelihood estimate; doesn't affect Coast-FIRE, which assumes a fixed steady return." />
        </label>
        <input
          id="assume-volatility"
          type="number"
          step="0.1"
          min="0"
          value={returnVolatility}
          onChange={(e) => setReturnVolatility(e.target.value)}
        />
        <button
          type="button"
          className="secondary-link"
          onClick={() => setReturnVolatility(asPercentString(DEFAULT_ASSUMPTIONS.returnVolatility))}
        >
          Reset
        </button>
      </div>
      <div className="field-row">
        <button type="button" onClick={() => void handleSave()}>
          Save assumptions
        </button>
      </div>
      {message && <p className="hint">{message}</p>}
    </details>
  );
}
