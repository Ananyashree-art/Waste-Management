// Small pieces used on many pages: badges, messages, empty states, stat tiles, tabs, icons and the status tracker.
import { Link } from 'react-router-dom';
import { initials } from '../format.js';
import { CATEGORIES } from '../../shared/labels.js';

const TONES = {
  PENDING: 'wait', SCHEDULED: 'info', COLLECTED: 'ok', CANCELLED: 'plain',
  OPEN: 'wait', IN_PROGRESS: 'info', RESOLVED: 'ok', REJECTED: 'bad',
  SENT: 'info', RECYCLED: 'ok',
  AVAILABLE: 'ok', REPAIR: 'bad', RETIRED: 'plain',
};

export function Badge({ code, tone, children }) {
  return <span className={`badge badge-${tone || TONES[code] || 'plain'}`}>{children}</span>;
}

// a coloured chip for a waste category (the colour of its bin)
export function Cat({ code, size = '' }) {
  const c = CATEGORIES[code];
  if (!c) return null;
  return <span className={`cat cat-${code} ${size}`}><i aria-hidden="true" />{c.label}</span>;
}

export function Errors({ list }) {
  if (!list?.length) return null;
  return (
    <div className="alert alert-bad" role="alert">
      {list.length === 1 ? list[0] : <ul>{list.map((e) => <li key={e}>{e}</li>)}</ul>}
    </div>
  );
}

export function Notice({ tone = 'info', children }) {
  return <div className={`alert alert-${tone}`} role={tone === 'ok' ? 'status' : undefined}>{children}</div>;
}

export function Loading() {
  return <div className="loading" aria-busy="true" aria-label="Loading"><span /><span /><span /></div>;
}

export function LoadError({ error }) {
  return <Notice tone="bad">{error?.message || 'Could not load this page.'}</Notice>;
}

export function Empty({ title, text, action, to, icon = 'bin' }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <Link className="btn btn-primary" to={to}>{action}</Link>}
    </div>
  );
}

export function PageHead({ title, sub, eyebrow, children }) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children && <div className="head-actions">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, to, tone = '', icon }) {
  const body = (
    <>
      {icon && <Icon name={icon} className="stat-icon" />}
      <span className="stat-label">{label}</span>
      <b className="stat-value">{value}</b>
      {hint && <span className="stat-hint">{hint}</span>}
    </>
  );
  return to ? <Link to={to} className={`stat ${tone}`}>{body}</Link> : <div className={`stat ${tone}`}>{body}</div>;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([key, label, count]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} className={value === key ? 'on' : ''} onClick={() => onChange(key)}>
          {label}{count != null && <span className="count">{count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ name, size = '' }) {
  let h = 0;
  for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360;
  return <span className={`avatar ${size}`} style={{ '--hue': h }} aria-hidden="true">{initials(name)}</span>;
}

// Submitted -> Scheduled -> Collected, as a row of steps
export function Tracker({ status }) {
  if (status === 'CANCELLED') return <div className="tracker cancelled"><span className="step bad">Cancelled</span></div>;
  const steps = ['PENDING', 'SCHEDULED', 'COLLECTED'];
  const names = { PENDING: 'Submitted', SCHEDULED: 'Scheduled', COLLECTED: 'Collected' };
  const at = steps.indexOf(status);
  return (
    <ol className="tracker" aria-label={`Status: ${names[status]}`}>
      {steps.map((s, i) => (
        <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''}>
          <span className="dotmark">{i < at || status === 'COLLECTED' ? '✓' : i + 1}</span>
          <span>{names[s]}</span>
        </li>
      ))}
    </ol>
  );
}

const PATHS = {
  bin: 'M16 20h32l-3 34a4 4 0 0 1-4 4H23a4 4 0 0 1-4-4zM12 20h40M26 20v-6h12v6M27 30v18M37 30v18',
  truck: 'M6 18h32v26H6zM38 28h10l8 9v7H38zM16 50a5 5 0 1 0 0-.1M46 50a5 5 0 1 0 0-.1',
  flag: 'M14 56V8M14 10h30l-6 9 6 9H14',
  recycle: 'M24 14l8-6 8 6M32 8v14M48 34l2 10-10 2M50 44 38 37M14 46l-8-4 4-9M6 42l12-7M22 54h20',
  people: 'M24 30a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM8 52c0-9 7-15 16-15s16 6 16 15M44 30a7 7 0 1 0 0-14M46 37c6 1 10 6 10 15',
  chart: 'M10 54h44M16 54V34M28 54V20M40 54V28M52 54V12',
  bell: 'M18 44V30a14 14 0 0 1 28 0v14l4 4H14zM27 52a5 5 0 0 0 10 0',
  calendar: 'M10 16h44v36H10zM10 26h44M22 10v10M42 10v10',
  pin: 'M32 58S14 38 14 26a18 18 0 0 1 36 0c0 12-18 32-18 32zM32 32a6 6 0 1 0 0-12 6 6 0 0 0 0 12z',
  leaf: 'M12 52C12 26 30 12 54 10c0 26-16 42-38 42M12 52l22-22',
  clock: 'M32 56a24 24 0 1 0 0-48 24 24 0 0 0 0 48zM32 18v14l10 6',
  search: 'M28 46a18 18 0 1 0 0-36 18 18 0 0 0 0 36zM41 41l14 14',
};

export function Icon({ name, className = 'icon' }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <path d={PATHS[name] || PATHS.bin} />
    </svg>
  );
}

export function Field({ label, hint, children, wide }) {
  return (
    <label className={`field${wide ? ' wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}
