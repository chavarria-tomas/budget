import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { getDefaultCurrency, setDefaultCurrency } from '../../core/settings/currencyPreference';

export default function CurrencySettings() {
  const savedCurrency = useLiveQuery(() => getDefaultCurrency(db), []);
  const [currency, setCurrency] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Seed the editable field from the saved value exactly once it's loaded — guarded by
  // `initialized` so it only ever applies on that first load, never clobbering an
  // in-progress edit on a later re-render. This is React's supported "adjust state
  // during render" pattern, not a side effect, so it belongs here rather than in a
  // useEffect (which would cost an extra render pass for no benefit).
  if (savedCurrency !== undefined && !initialized) {
    setCurrency(savedCurrency);
    setInitialized(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await setDefaultCurrency(db, currency);
    setMessage(`Default currency set to ${currency.trim().toUpperCase() || 'USD'}.`);
  }

  return (
    <div>
      <h2>Default currency</h2>
      <p className="hint">New transactions pre-fill with this currency. Doesn't affect envelopes or past entries.</p>
      <form onSubmit={handleSubmit} className="field-row">
        <input
          type="text"
          value={currency}
          onChange={(e) => {
            setCurrency(e.target.value);
            setMessage(null);
          }}
          maxLength={3}
          className="currency-input"
          aria-label="Default currency"
        />
        <button type="submit">Save</button>
      </form>
      {message && <p className="hint">{message}</p>}
    </div>
  );
}
