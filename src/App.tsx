import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { db } from './core/db';
import { ensureSeedAccounts } from './features/accounts/api';
import { postDueRecurringRules } from './features/recurring/api';
import { resolvePendingTransactions } from './features/transactions/api';
import PinGate from './core/pin/PinGate';

export default function App() {
  useEffect(() => {
    void ensureSeedAccounts(db)
      .then(() => postDueRecurringRules(db))
      .then(() => resolvePendingTransactions(db));
  }, []);

  return (
    <PinGate>
      <RouterProvider router={router} />
    </PinGate>
  );
}
