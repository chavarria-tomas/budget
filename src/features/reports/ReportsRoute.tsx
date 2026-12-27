import { lazy, Suspense } from 'react';

// Lazy: Nivo isn't needed for any core data-entry flow, so keep it out of the main bundle.
const ReportsPage = lazy(() => import('./ReportsPage'));

export default function ReportsRoute() {
  return (
    <Suspense fallback={<p>Loading reports…</p>}>
      <ReportsPage />
    </Suspense>
  );
}
