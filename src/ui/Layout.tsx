import { Link, Outlet, useLocation } from 'react-router-dom';
import CategoryDatalist from '../features/categories/CategoryDatalist';
import UpdateBanner from './UpdateBanner';
import './Layout.css';

const PRIMARY_LINKS = [
  { to: '/', label: 'Overview' },
  { to: '/transactions', label: 'Transactions' },
  { to: '/envelopes', label: 'Envelopes' },
];
const SECONDARY_LINKS = [
  { to: '/accounts', label: 'Accounts' },
  { to: '/recurring', label: 'Recurring' },
  { to: '/reports', label: 'Reports' },
  { to: '/projections', label: 'Projections' },
  { to: '/settings', label: 'Settings' },
];

function isActive(pathname: string, to: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

export default function Layout() {
  const { pathname } = useLocation();
  const isMoreActive = pathname === '/more' || SECONDARY_LINKS.some((l) => isActive(pathname, l.to));

  return (
    <div className="app-shell">
      <nav className="app-sidebar">
        <span className="app-nav-brand">Budget</span>
        <ul>
          {[...PRIMARY_LINKS, ...SECONDARY_LINKS].map((link) => (
            <li key={link.to}>
              <Link to={link.to} className={isActive(pathname, link.to) ? 'active' : undefined}>
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <main className="app-content">
        <Outlet />
      </main>

      <nav className="app-tabbar">
        {PRIMARY_LINKS.map((link) => (
          <Link key={link.to} to={link.to} className={isActive(pathname, link.to) ? 'active' : undefined}>
            {link.label}
          </Link>
        ))}
        <Link to="/more" className={isMoreActive ? 'active' : undefined}>
          More
        </Link>
      </nav>

      <CategoryDatalist />
      <UpdateBanner />
    </div>
  );
}
