import { Link } from 'react-router-dom';

const LINKS = [
  { to: '/accounts', label: 'Accounts' },
  { to: '/recurring', label: 'Recurring' },
  { to: '/reports', label: 'Reports' },
  { to: '/projections', label: 'Projections' },
  { to: '/settings', label: 'Settings' },
];

export default function MorePage() {
  return (
    <div>
      <h1>More</h1>
      <div className="card-list">
        {LINKS.map((link) => (
          <Link key={link.to} to={link.to} className="card-row">
            <div className="meta">
              <div className="payee">{link.label}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
