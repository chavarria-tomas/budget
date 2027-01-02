import { useEffect, useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import { hasPinSet, setPin, verifyPin, clearPin } from '../../core/pin/pinLock';

type Mode = 'view' | 'set' | 'change' | 'remove';

function isValidPin(pin: string): boolean {
  return /^\d{4,}$/.test(pin);
}

export default function PinSettings() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [mode, setMode] = useState<Mode>('view');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void hasPinSet(db).then(setEnabled);
  }, []);

  function resetFields() {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setError(null);
  }

  function cancel() {
    setMode('view');
    resetFields();
  }

  async function handleSet(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isValidPin(newPin)) {
      setError('PIN must be at least 4 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('PINs do not match.');
      return;
    }
    await setPin(db, newPin);
    setEnabled(true);
    setMode('view');
    setMessage('PIN lock enabled.');
    resetFields();
  }

  async function handleChange(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!(await verifyPin(db, currentPin))) {
      setError('Current PIN is incorrect.');
      return;
    }
    if (!isValidPin(newPin)) {
      setError('New PIN must be at least 4 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('New PINs do not match.');
      return;
    }
    await setPin(db, newPin);
    setMode('view');
    setMessage('PIN changed.');
    resetFields();
  }

  async function handleRemove(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!(await verifyPin(db, currentPin))) {
      setError('Current PIN is incorrect.');
      return;
    }
    await clearPin(db);
    setEnabled(false);
    setMode('view');
    setMessage('PIN lock removed.');
    resetFields();
  }

  if (enabled === null) return null;

  return (
    <div>
      <h2>App lock</h2>
      {message && <p className="hint">{message}</p>}

      {mode === 'view' && (
        <div className="field-row">
          <span>{enabled ? 'PIN lock is enabled.' : 'No PIN set — anyone with this device can open the app.'}</span>
          {enabled ? (
            <>
              <button type="button" onClick={() => setMode('change')}>
                Change PIN
              </button>
              <button type="button" onClick={() => setMode('remove')}>
                Remove PIN
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setMode('set')}>
              Set a PIN
            </button>
          )}
        </div>
      )}

      {mode === 'set' && (
        <form onSubmit={handleSet} className="scenario-form">
          <div className="field-row">
            <label htmlFor="pin-new">New PIN</label>
            <input
              id="pin-new"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
            />
          </div>
          <div className="field-row">
            <label htmlFor="pin-confirm">Confirm</label>
            <input
              id="pin-confirm"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
            />
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="field-row">
            <button type="submit">Set PIN</button>
            <button type="button" onClick={cancel}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {mode === 'change' && (
        <form onSubmit={handleChange} className="scenario-form">
          <div className="field-row">
            <label htmlFor="pin-current">Current PIN</label>
            <input
              id="pin-current"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
            />
          </div>
          <div className="field-row">
            <label htmlFor="pin-new">New PIN</label>
            <input
              id="pin-new"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
            />
          </div>
          <div className="field-row">
            <label htmlFor="pin-confirm">Confirm</label>
            <input
              id="pin-confirm"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
            />
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="field-row">
            <button type="submit">Save new PIN</button>
            <button type="button" onClick={cancel}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {mode === 'remove' && (
        <form onSubmit={handleRemove} className="scenario-form">
          <div className="field-row">
            <label htmlFor="pin-current">Current PIN</label>
            <input
              id="pin-current"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
            />
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="field-row">
            <button type="submit">Remove PIN lock</button>
            <button type="button" onClick={cancel}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <details className="disclosure-note">
        <summary>About this lock</summary>
        <p className="hint">
          This is a screen lock, not encryption — it hides the app behind a PIN on open, but your data itself isn't
          encrypted on this device, and background sync can still run while locked. It stops someone glancing at
          your screen, not someone with direct access to the device's storage.
        </p>
      </details>
    </div>
  );
}
