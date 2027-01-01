import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { db } from './core/db';
import { ensureSeedAccounts } from './features/accounts/api';
import { ensureUncategorizedCategory } from './features/categories/api';
import { ensureUncategorizedEnvelope, backfillEnvelopeIdentity } from './features/envelopes/api';
import { postDueRecurringRules } from './features/recurring/api';
import { resolvePendingTransactions } from './features/transactions/api';
import PinGate from './core/pin/PinGate';
import { startSyncTriggers } from './core/sync/syncTriggers';

export default function App() {
  useEffect(() => {
    void ensureSeedAccounts(db)
      .then(() => ensureUncategorizedCategory(db))
      .then(() => backfillEnvelopeIdentity(db))
      .then(() => ensureUncategorizedEnvelope(db))
      .then(() => postDueRecurringRules(db))
      .then(() => resolvePendingTransactions(db));
    return startSyncTriggers(db);
  }, []);

  return (
    <PinGate>
      <RouterProvider router={router} />
    </PinGate>
  );
}
