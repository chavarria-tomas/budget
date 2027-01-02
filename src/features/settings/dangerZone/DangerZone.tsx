import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../../core/db';
import { deleteAllTransactions } from '../../transactions/api';
import { deleteAllLocalData } from './resetLocalData';
import ConfirmDialog from '../../../ui/ConfirmDialog';

const RESET_PHRASE = 'delete';

export default function DangerZone() {
  const count = useLiveQuery(() => db.transactions.count(), []);
  const envelopeCount = useLiveQuery(() => db.envelopes.count(), []);
  const accountCount = useLiveQuery(() => db.accounts.count(), []);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [resetPhraseInput, setResetPhraseInput] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  async function handleConfirm() {
    setConfirming(false);
    const deleted = await deleteAllTransactions(db);
    setMessage(`Deleted ${deleted} transaction${deleted === 1 ? '' : 's'}. Envelopes, categories, and recurring rules are untouched.`);
  }

  async function handleResetEverything() {
    setResetting(true);
    setResetError(null);
    try {
      await deleteAllLocalData(db);
      window.location.reload();
    } catch (err) {
      setResetting(false);
      setResetError(err instanceof Error ? err.message : 'Reset failed');
    }
  }

  return (
    <div>
      <h2>Danger zone</h2>
      <div className="field-row">
        <span>
          {count === undefined ? 'Loading…' : `${count} transaction${count === 1 ? '' : 's'} recorded so far.`}
        </span>
        <button type="button" className="button-danger" disabled={!count} onClick={() => setConfirming(true)}>
          Delete all transaction history
        </button>
      </div>
      {message && <p className="hint">{message}</p>}
      <ConfirmDialog
        open={confirming}
        title="Delete all transaction history?"
        message={`This removes all ${count ?? 0} transactions from the app on every synced device, for good — there's no undo inside the app. If you sync to Google Sheets: this doesn't erase the history already written there. Past transactions can still exist in that spreadsheet's Archive tab(s) and in any backup copies already taken — delete those directly in Google Sheets/Drive if you need them gone for good. Envelopes, categories, accounts, and recurring rules are kept as-is.`}
        confirmLabel="Delete all transactions"
        onConfirm={handleConfirm}
        onCancel={() => setConfirming(false)}
      />

      <h3>Nuclear option</h3>
      <p className="hint">
        Deletes everything stored on this device — {envelopeCount ?? 0} envelope{envelopeCount === 1 ? '' : 's'},{' '}
        {accountCount ?? 0} account{accountCount === 1 ? '' : 's'}, all transactions, categories, recurring rules,
        yearly goals, your PIN, and the sync connection itself. The app reloads into a blank, first-launch state
        afterward. A connected Google Sheets spreadsheet is never touched — only this device's local copy. Any local
        change not yet synced is lost for good.
      </p>
      <div className="field-row">
        <input
          type="text"
          value={resetPhraseInput}
          onChange={(e) => setResetPhraseInput(e.target.value)}
          placeholder={`Type "${RESET_PHRASE}" to confirm`}
          aria-label={`Type ${RESET_PHRASE} to confirm`}
          disabled={resetting}
        />
        <button
          type="button"
          className="button-danger"
          disabled={resetPhraseInput.trim().toLowerCase() !== RESET_PHRASE || resetting}
          onClick={() => void handleResetEverything()}
        >
          {resetting ? 'Deleting…' : 'Delete all local data'}
        </button>
      </div>
      {resetError && <p className="form-error">{resetError}</p>}
    </div>
  );
}
