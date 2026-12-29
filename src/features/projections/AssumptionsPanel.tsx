import { useState } from 'react';
import { db } from '../../core/db';
import { setProjectionAssumptions, type ProjectionAssumptions } from './assumptions';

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
  const [message, setMessage] = useState<string | null>(null);

  async function handleSave() {
    await setProjectionAssumptions(db, {
      assumedAnnualReturn: (Number(assumedAnnualReturn) || 0) / 100,
      preserveCapitalRate: (Number(preserveCapitalRate) || 0) / 100,
      spendDownRate: (Number(spendDownRate) || 0) / 100,
      burnRateTrailingMonths: Math.max(1, Number(burnRateTrailingMonths) || 1),
    });
    setMessage('Assumptions saved.');
  }

  return (
    <details className="assumptions-panel">
      <summary>Assumptions</summary>
      <div className="field-row">
        <label htmlFor="assume-return">Assumed annual return (%)</label>
        <input
          id="assume-return"
          type="number"
          step="0.1"
          value={assumedAnnualReturn}
          onChange={(e) => setAssumedAnnualReturn(e.target.value)}
        />
      </div>
      <div className="field-row">
        <label htmlFor="assume-preserve">Preserve-capital rate (%)</label>
        <input
          id="assume-preserve"
          type="number"
          step="0.1"
          value={preserveCapitalRate}
          onChange={(e) => setPreserveCapitalRate(e.target.value)}
        />
      </div>
      <div className="field-row">
        <label htmlFor="assume-spenddown">Spend-down rate (%)</label>
        <input
          id="assume-spenddown"
          type="number"
          step="0.1"
          value={spendDownRate}
          onChange={(e) => setSpendDownRate(e.target.value)}
        />
      </div>
      <div className="field-row">
        <label htmlFor="assume-window">Burn-rate window (months)</label>
        <input
          id="assume-window"
          type="number"
          step="1"
          min="1"
          value={burnRateTrailingMonths}
          onChange={(e) => setBurnRateTrailingMonths(e.target.value)}
        />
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
