import { useState, type FormEvent } from 'react';
import { db } from '../../../core/db';
import { upsertScenario } from './api';
import type { Scenario } from './types';

interface ScenarioFormProps {
  editing?: Scenario;
  /** For placeholders only — shows what blank fields would currently resolve to. */
  defaultAnnualSpend: number;
  defaultEndDate?: string;
  defaultAssumedAnnualReturn: number;
  defaultReturnVolatility: number;
  onDone: () => void;
}

// A stored fraction like 0.035 displayed as a percentage (×100) can pick up IEEE-754
// noise (3.5000000000000004) — round to a sane number of decimal places for display.
function asPercentString(fraction: number): string {
  return String(Math.round(fraction * 100_000) / 1000);
}

export default function ScenarioForm({
  editing,
  defaultAnnualSpend,
  defaultEndDate,
  defaultAssumedAnnualReturn,
  defaultReturnVolatility,
  onDone,
}: ScenarioFormProps) {
  const [name, setName] = useState(editing?.name ?? '');
  const [annualSpend, setAnnualSpend] = useState(editing?.annualSpend !== undefined ? String(editing.annualSpend) : '');
  const [endDate, setEndDate] = useState(editing?.endDate ?? '');
  const [assumedAnnualReturn, setAssumedAnnualReturn] = useState(
    editing?.assumedAnnualReturn !== undefined ? asPercentString(editing.assumedAnnualReturn) : '',
  );
  const [returnVolatility, setReturnVolatility] = useState(
    editing?.returnVolatility !== undefined ? asPercentString(editing.returnVolatility) : '',
  );
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Give the scenario a name.');
      return;
    }

    await upsertScenario(db, editing?.id, {
      name: name.trim(),
      annualSpend: annualSpend.trim() ? Number(annualSpend) : undefined,
      endDate: endDate || undefined,
      assumedAnnualReturn: assumedAnnualReturn.trim() ? Number(assumedAnnualReturn) / 100 : undefined,
      returnVolatility: returnVolatility.trim() ? Number(returnVolatility) / 100 : undefined,
    });
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="scenario-form">
      <div className="field-row">
        <label htmlFor="scenario-name">Name</label>
        <input
          id="scenario-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Retire sooner"
          required
        />
      </div>

      <p className="hint">Leave any field below blank to use the value set above for this scenario.</p>

      <div className="field-row">
        <label htmlFor="scenario-annual-spend">Annual spend</label>
        <input
          id="scenario-annual-spend"
          type="number"
          step="100"
          min="0"
          value={annualSpend}
          onChange={(e) => setAnnualSpend(e.target.value)}
          placeholder={String(Math.round(defaultAnnualSpend))}
        />
      </div>

      <div className="field-row">
        <label htmlFor="scenario-end-date">End date</label>
        <input id="scenario-end-date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        <span className="hint">{defaultEndDate ? `blank = ${defaultEndDate}` : 'blank = none set above yet'}</span>
      </div>

      <div className="field-row">
        <label htmlFor="scenario-return">Assumed annual return (%)</label>
        <input
          id="scenario-return"
          type="number"
          step="0.1"
          value={assumedAnnualReturn}
          onChange={(e) => setAssumedAnnualReturn(e.target.value)}
          placeholder={asPercentString(defaultAssumedAnnualReturn)}
        />
      </div>

      <div className="field-row">
        <label htmlFor="scenario-volatility">Return volatility (%)</label>
        <input
          id="scenario-volatility"
          type="number"
          step="0.1"
          min="0"
          value={returnVolatility}
          onChange={(e) => setReturnVolatility(e.target.value)}
          placeholder={asPercentString(defaultReturnVolatility)}
        />
      </div>

      {error && <p className="form-error">{error}</p>}

      <div className="field-row">
        <button type="submit">{editing ? 'Save changes' : 'Add scenario'}</button>
        {editing && (
          <button type="button" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
