import { createHashRouter } from 'react-router-dom';
import Layout from './ui/Layout';
import OverviewPage from './features/overview/OverviewPage';
import TransactionsPage from './features/transactions/TransactionsPage';
import EnvelopesPage from './features/envelopes/EnvelopesPage';
import CategoryDetailPage from './features/envelopes/CategoryDetailPage';
import AccountsPage from './features/accounts/AccountsPage';
import RecurringPage from './features/recurring/RecurringPage';
import ReportsRoute from './features/reports/ReportsRoute';
import ProjectionsPage from './features/projections/ProjectionsPage';
import SettingsPage from './features/settings/SettingsPage';
import MorePage from './features/more/MorePage';

// HashRouter: GitHub Pages serves static files only, with no server-side
// rewrite to support deep-link refreshes under a path-based router.
export const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'transactions', element: <TransactionsPage /> },
      { path: 'envelopes', element: <EnvelopesPage /> },
      { path: 'envelopes/:categoryId', element: <CategoryDetailPage /> },
      { path: 'accounts', element: <AccountsPage /> },
      { path: 'recurring', element: <RecurringPage /> },
      { path: 'reports', element: <ReportsRoute /> },
      { path: 'projections', element: <ProjectionsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'more', element: <MorePage /> },
    ],
  },
]);
