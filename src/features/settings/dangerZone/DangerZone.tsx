import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../../core/db';
import { deleteAllTransactions } from '../../transactions/api';
import ConfirmDialog from '../../../ui/ConfirmDialog';

export default function DangerZone() {
  const count = useLiveQuery(() => db.transactions.count(), []);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleConfirm() {
    setConfirming(false);
    const deleted = await deleteAllTransactions(db);
    setMessage(`Deleted ${deleted} transaction${deleted === 1 ? '' : 's'}. Envelopes, categories, and recurring rules are untouched.`);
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
        message={`This permanently deletes all ${count ?? 0} transactions on every synced device. Envelopes, categories, accounts, and recurring rules are kept as-is. This can't be undone.`}
        confirmLabel="Delete all transactions"
        onConfirm={handleConfirm}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
