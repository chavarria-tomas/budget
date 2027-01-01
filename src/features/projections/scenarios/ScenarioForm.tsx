import { useState, type FormEvent } from 'react';
import { db } from '../../../core/db';
import { upsertScenario } from './api';
import type { Scenario, WithdrawalStrategy } from './types';

const STRATEGIES: { value: WithdrawalStrategy; label: string }[] = [
  { value: 'preserve-capital', label: 'Preserve capital (3%)' },
  { value: 'spend-down', label: 'Spend down (5%)' },
  { value: 'custom', label: 'Custom rate' },
];

interface ScenarioFormProps {
  editing?: Scenario;
  onDone: () => void;
}

// A stored fraction like 0.035 displayed as a percentage (×100) can pick up IEEE-754
// noise (3.5000000000000004) — round to a sane number of decimal places for display.
function asPercentString(fraction: number): string {
  return String(Math.round(fraction * 100_000) / 1000);
}

export default function ScenarioForm({ editing, onDone }: ScenarioFormProps) {
  const [name, setName] = useState(editing?.name ?? '');
  const [strategy, setStrategy] = useState<WithdrawalStrategy>(editing?.withdrawalStrategy ?? 'preserve-capital');
  const [customRate, setCustomRate] = useState(
    editing?.customWithdrawalRate ? asPercentString(editing.customWithdrawalRate) : '4',
  );
  const [retirementDate, setRetirementDate] = useState(editing?.retirementDate ?? '');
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
      withdrawalStrategy: strategy,
      customWithdrawalRate: strategy === 'custom' ? Number(customRate) / 100 : undefined,
      retirementDate: retirementDate || undefined,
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
          placeholder="Retire at 62"
          required
        />
      </div>

      <div className="field-row">
        <label htmlFor="scenario-strategy">Withdrawal</label>
        <select
          id="scenario-strategy"
          value={strategy}
          onChange={(e) => setStrategy(e.target.value as WithdrawalStrategy)}
        >
          {STRATEGIES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        {strategy === 'custom' && (
          <>
            <input
              type="number"
              step="0.1"
              min="0"
              value={customRate}
              onChange={(e) => setCustomRate(e.target.value)}
              className="interval-input"
            />
            <span className="hint">%</span>
          </>
        )}
      </div>

      <div className="field-row">
        <label htmlFor="scenario-date">Retirement date</label>
        <input
          id="scenario-date"
          type="date"
          value={retirementDate}
          onChange={(e) => setRetirementDate(e.target.value)}
        />
        <span className="hint">optional — omit to project against today</span>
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
