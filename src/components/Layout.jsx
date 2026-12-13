// The frame around every page: brand bar with the bell and the user's name, a short menu for the role, the footer.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../session.jsx';
import { api } from '../api.js';
import { CORP, ROLES } from '../../shared/labels.js';
import { Avatar, Icon } from './bits.jsx';
import { stamp } from '../format.js';

const MENUS = {
  ADMIN: [['/home', 'Dashboard'], ['/requests', 'Requests'], ['/complaints', 'Complaints'], ['/recycling', 'Recycling'], ['/vehicles', 'Vehicles'], ['/people', 'People'], ['/reports', 'Reports'], ['/guide', 'Guide']],
  COLLECTOR: [['/home', 'Today'], ['/requests', 'My pickups'], ['/recycling', 'Recycling'], ['/guide', 'Sorting guide']],
  CITIZEN: [['/home', 'Home'], ['/requests/new', 'Request pickup'], ['/requests', 'My requests'], ['/complaints', 'Complaints'], ['/guide', 'Sorting guide']],
};

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="10" />
      <path className="can" d="M12 14h16l-1.6 16a2 2 0 0 1-2 1.8h-8.8a2 2 0 0 1-2-1.8z" />
      <path className="lid" d="M10 14h20M17 14v-2.5h6V14" />
      <path className="sprout" d="M20 18.5c3 0 4.5 2.5 3.8 5.2-2.6.2-5.3-1-5.8-3.6M20 18.5c-1.2 2.2-1 5 .6 7" />
    </svg>
  );
}

function Bell() {
  const [data, setData] = useState({ unread: 0, notifications: [] });
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const load = () => api.get('/notifications').then(setData).catch(() => {});
  useEffect(() => { if (pathname !== '/logout') load(); setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  async function go(n) {
    if (!n.read) await api.post('/notifications/read', { id: n.id }).catch(() => {});
    setOpen(false);
    if (n.link) navigate(n.link);
    load();
  }
  async function readAll() {
    await api.post('/notifications/read', {});
    load();
  }

  return (
    <div className="bell" ref={box}>
      <button type="button" className="bell-btn" onClick={() => { if (!open) load(); setOpen(!open); }} aria-expanded={open} aria-label={`Notifications, ${data.unread} unread`}>
        <Icon name="bell" />
        {data.unread > 0 && <span className="dot">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="bell-panel">
          <div className="bell-head">
            <b>Notifications</b>
            {data.unread > 0 && <button type="button" className="link-btn" onClick={readAll}>Mark all read</button>}
          </div>
          {data.notifications.length === 0 && <p className="muted bell-empty">Nothing yet. Updates about pickups and complaints show up here.</p>}
          <ul>
            {data.notifications.slice(0, 12).map((n) => (
              <li key={n.id}>
                <button type="button" className={n.read ? '' : 'unread'} onClick={() => go(n)}>
                  <b>{n.title}</b>
                  <span>{n.body}</span>
                  <small>{stamp(n.at)}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function Layout({ children }) {
  const { user } = useSession();
  const menu = user ? MENUS[user.role] : null;
  const nav = (cls, label) => menu && (
    <nav className={`menu ${cls}`} aria-label={label}>
      {menu.map(([to, text]) => <NavLink key={to} to={to} end={to === '/home' || to === '/requests'}>{text}</NavLink>)}
    </nav>
  );
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-in">
          <Link to={user ? '/home' : '/'} className="brand">
            <Logo />
            <span>
              <b>WMS</b>
              <small>{CORP}</small>
            </span>
          </Link>
          {nav('menu-wide', 'Main')}
          {user && (
            <div className="who">
              <Bell />
              <Link to="/profile" className="who-link" title="My profile">
                <Avatar name={user.name} size="sm" />
                <span className="who-text">
                  <b>{user.name.split(' ')[0]}</b>
                  <small>{ROLES[user.role]}</small>
                </span>
              </Link>
              <Link className="btn btn-ghost btn-sm" to="/logout">Sign out</Link>
            </div>
          )}
        </div>
        {nav('menu-narrow', 'Main (small screens)')}
      </header>
      <main className="main">{children}</main>
      <footer className="foot">
        <div>{CORP} · Solid Waste Management Department</div>
        <div>WMS prototype for a college project. All people and data are made up.</div>
      </footer>
    </div>
  );
}
