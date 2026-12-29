import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { todayISO } from '../../core/period';
import { isCountedInBalance } from '../reports/netWorth';
import BalanceSnapshotForm from './BalanceSnapshotForm';
import { ACCOUNT_TYPE_DISPLAY_ORDER } from './constants';

export default function AccountsPage() {
  const accounts = useLiveQuery(
    () =>
      db.accounts
        .toArray()
        .then((all) =>
          all.sort((a, b) => ACCOUNT_TYPE_DISPLAY_ORDER.indexOf(a.type) - ACCOUNT_TYPE_DISPLAY_ORDER.indexOf(b.type)),
        ),
    [],
    [],
  );
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const snapshots = useLiveQuery(() => db.balanceSnapshots.toArray(), [], []);
  const [snapshotFormFor, setSnapshotFormFor] = useState<string | null>(null);

  function debitBalance(): { amount: number; pendingCount: number; pendingIncoming: number } {
    const asOfDate = todayISO();
    let amount = 0;
    let pendingCount = 0;
    let pendingIncoming = 0;
    for (const tx of transactions ?? []) {
      if (tx.amountUsd === null) {
        if (tx.fxStatus === 'pending') pendingCount += 1;
        // 'original-only' is a deliberate, permanent exclusion — not awaiting anything
      } else if (isCountedInBalance(tx, asOfDate)) {
        amount += tx.amountUsd;
      } else {
        pendingIncoming += tx.amountUsd;
      }
    }
    return { amount, pendingCount, pendingIncoming };
  }

  function latestSnapshot(accountId: string) {
    const forAccount = (snapshots ?? []).filter((s) => s.accountId === accountId);
    if (forAccount.length === 0) return undefined;
    return forAccount.reduce((a, b) => (a.date >= b.date ? a : b));
  }

  return (
    <div>
      <h1>Accounts</h1>
      <ul className="account-list">
        {(accounts ?? []).map((account) => {
          if (account.type === 'debit') {
            const { amount, pendingCount, pendingIncoming } = debitBalance();
            return (
              <li key={account.id}>
                <strong>{account.name}</strong> — ${amount.toFixed(2)}
                {pendingIncoming > 0 && <span className="hint"> (+${pendingIncoming.toFixed(2)} pending)</span>}
                {pendingCount > 0 && (
                  <span className="badge badge-warn">{pendingCount} pending fx</span>
                )}
              </li>
            );
          }

          const snapshot = latestSnapshot(account.id);
          return (
            <li key={account.id}>
              <strong>{account.name}</strong> —{' '}
              {snapshot ? `$${snapshot.balanceUsd.toFixed(2)} (as of ${snapshot.date})` : 'no balance recorded yet'}
              <button type="button" onClick={() => setSnapshotFormFor(account.id)}>
                Record balance
              </button>
              {snapshotFormFor === account.id && (
                <BalanceSnapshotForm accountId={account.id} onDone={() => setSnapshotFormFor(null)} />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
