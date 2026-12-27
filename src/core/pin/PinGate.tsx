import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { db } from '../db';
import { hasPinSet, verifyPin } from './pinLock';

interface PinGateProps {
  children: ReactNode;
}

/** Locks the whole app behind a PIN entry screen on every fresh load, if one is set. */
export default function PinGate({ children }: PinGateProps) {
  const [locked, setLocked] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void hasPinSet(db).then(setLocked);
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (await verifyPin(db, pin)) {
      setLocked(false);
    } else {
      setError('Incorrect PIN.');
      setPin('');
    }
  }

  if (locked === null) return null; // avoid a flash of the lock screen while checking
  if (!locked) return <>{children}</>;

  return (
    <div className="pin-gate">
      <form onSubmit={handleSubmit} className="pin-gate-form">
        <h1>Enter PIN</h1>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          value={pin}
          onChange={(e) => {
            setPin(e.target.value);
            setError(null);
          }}
        />
        {error && <p className="form-error">{error}</p>}
        <button type="submit">Unlock</button>
      </form>
    </div>
  );
}
