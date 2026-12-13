// The first page after sign-in, different for each role.
import { Link } from 'react-router-dom';
import { useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Badge, Cat, Empty, Icon, LoadError, Loading, PageHead, Stat, Tracker } from '../components/bits.jsx';
import { date, dayName, kg, shortDate, ymd } from '../format.js';
import { CATEGORIES, SLOTS } from '../../shared/labels.js';

export default function Home() {
  const { user } = useSession();
  const { data, error, loading } = useApi('/home');
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} />;
  if (data.role === 'CITIZEN') return <CitizenHome user={user} d={data} />;
  if (data.role === 'COLLECTOR') return <CollectorHome user={user} d={data} />;
  return <AdminHome user={user} d={data} />;
}

const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export function RequestCard({ r, who }) {
  return (
    <Link to={`/requests/${r.id}`} className="req-card">
      <div className="req-top">
        <Cat code={r.category} />
        <span className="ref">{r.ref}</span>
      </div>
      <b>{r.description}</b>
      <span className="muted small"><Icon name="pin" className="mini" /> {r.address} · {r.wardName}</span>
      {who === 'collector' && <span className="small">{r.citizenName} · {r.citizenPhone}</span>}
      {r.pickupDate
        ? <span className="small when"><Icon name="calendar" className="mini" /> {dayName(r.pickupDate)} · {r.slotLabel}</span>
        : <span className="small muted">Waiting to be scheduled{r.preferredDate ? ` · asked for ${shortDate(r.preferredDate)}` : ''}</span>}
      {who === 'citizen' && <Tracker status={r.status} />}
    </Link>
  );
}

function CitizenHome({ user, d }) {
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow light">{hello()}, {user.name.split(' ')[0]}</div>
          <h1>{d.nextPickup ? `Next pickup: ${dayName(d.nextPickup.pickup_date)}` : 'Have waste to hand over?'}</h1>
          <p>{d.nextPickup ? `${SLOTS[d.nextPickup.slot].label}. Keep the bags sorted and ready at the gate.` : 'Ask for a pickup and the ward team will give you a date and time slot.'}</p>
          <div className="row">
            <Link to="/requests/new" className="btn btn-accent">Request a pickup</Link>
            <Link to="/complaints/new" className="btn btn-ghost-light">Report a problem</Link>
          </div>
        </div>
        <div className="hero-figures">
          <div><b>{kg(d.totals.kg)}</b><span>handed over so far</span></div>
          <div><b>{kg(d.totals.recycledKg)}</b><span>of it sent for recycling</span></div>
        </div>
      </section>

      <div className="section-head"><h2>Open requests</h2><Link to="/requests">All my requests</Link></div>
      {d.open.length === 0
        ? <Empty title="No open requests" text="Requests you make show up here with their status." action="Request a pickup" to="/requests/new" />
        : <div className="cards">{d.open.map((r) => <RequestCard key={r.id} r={r} who="citizen" />)}</div>}

      <div className="two-col top-gap">
        <div className="card">
          <div className="section-head tight"><h2>My complaints</h2><Link to="/complaints">See all</Link></div>
          {d.complaints.length === 0 ? <p className="muted">No complaints raised.</p> : (
            <ul className="plain-list">
              {d.complaints.map((c) => (
                <li key={c.id}><Link to={`/complaints/${c.id}`}><b>{c.typeLabel}</b><span className="muted small">{c.ref} · {shortDate(c.createdAt)}</span></Link><Badge code={c.status}>{c.statusLabel}</Badge></li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="section-head tight"><h2>Sort it right</h2><Link to="/guide">Sorting guide</Link></div>
          <ul className="bin-list">
            {Object.entries(CATEGORIES).map(([code, c]) => (
              <li key={code}><Cat code={code} /><span className="muted small">{c.bin} · {c.hint}</span></li>
            ))}
          </ul>
        </div>
      </div>
      {d.recent.length > 0 && (
        <>
          <div className="section-head"><h2>Recently finished</h2></div>
          <div className="table-wrap"><table className="table">
            <tbody>{d.recent.map((r) => (
              <tr key={r.id}><td><Link to={`/requests/${r.id}`}>{r.ref}</Link></td><td><Cat code={r.category} /></td><td className="muted recent-hide">{r.description}</td><td><Badge code={r.status}>{r.statusLabel}</Badge></td><td className="muted nowrap">{shortDate(r.updatedAt)}</td></tr>
            ))}</tbody>
          </table></div>
        </>
      )}
    </>
  );
}

function CollectorHome({ user, d }) {
  const t = ymd();
  const sunday = new Date().getDay() === 0;
  return (
    <>
      <PageHead eyebrow={`${hello()}, ${user.name.split(' ')[0]}`} title={`Today · ${dayName(t)}`} sub={sunday ? 'No collection rounds on Sundays.' : 'Your pickups for today, in slot order. Mark each one when it is done.'} />
      <div className="stats">
        <Stat label="Due now" value={d.today.length} hint={d.today.some((r) => r.pickupDate < t) ? 'includes overdue' : 'today'} tone={d.today.length ? 'warm' : ''} icon="clock" />
        <Stat label="Done today" value={d.doneToday} icon="flag" />
        <Stat label="Last 7 days" value={d.week.pickups} hint={kg(d.week.kg)} icon="truck" />
        <Stat label="Coming up" value={d.upcoming.length} icon="calendar" to="/requests?status=SCHEDULED" />
      </div>
      <div className="section-head"><h2>Due now</h2></div>
      {d.today.length === 0
        ? <Empty icon="flag" title="Nothing due right now" text="New pickups given to you appear here on their day." />
        : <div className="cards">{d.today.map((r) => (
          <div key={r.id} className="due-wrap">
            {r.pickupDate < t && <span className="overdue">Overdue since {shortDate(r.pickupDate)}</span>}
            <RequestCard r={r} who="collector" />
          </div>
        ))}</div>}
      <div className="section-head"><h2>Coming up</h2><Link to="/requests">All my pickups</Link></div>
      {d.upcoming.length === 0 ? <p className="muted">Nothing scheduled yet.</p> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Day</th><th>Slot</th><th>Request</th><th>Waste</th><th>Address</th></tr></thead>
          <tbody>{d.upcoming.map((r) => (
            <tr key={r.id}><td className="nowrap">{dayName(r.pickupDate)}</td><td className="nowrap">{r.slotLabel}</td><td><Link to={`/requests/${r.id}`}>{r.ref}</Link></td><td><Cat code={r.category} /></td><td>{r.address}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}

function Bars({ rows, valueKey = 'kg', labelKey = 'label', catKey }) {
  const max = Math.max(1, ...rows.map((r) => r[valueKey]));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r[labelKey]}>
          <span className="bar-label">{r[labelKey]}</span>
          <span className="bar-track"><span className={`bar-fill ${catKey ? `fill-${r[catKey]}` : ''}`} style={{ width: `${(r[valueKey] / max) * 100}%` }} /></span>
          <b className="bar-value">{kg(r[valueKey])}</b>
        </li>
      ))}
    </ul>
  );
}

function AdminHome({ user, d }) {
  const s = d.stats;
  const maxDay = Math.max(1, ...d.days.map((x) => x.kg));
  return (
    <>
      <PageHead eyebrow={`${hello()}, ${user.name.split(' ')[0]}`} title="Ward operations" sub={`${date(ymd())} · requests, pickups, complaints and recycling at a glance`}>
        <Link to="/reports" className="btn btn-outline">Reports</Link>
      </PageHead>
      <div className="stats">
        <Stat label="Waiting to schedule" value={s.pending} to="/requests?status=PENDING" tone={s.pending ? 'warm' : ''} icon="clock" />
        <Stat label="Pickups today" value={s.today} hint={s.overdue ? `${s.overdue} overdue` : 'none overdue'} to="/requests?status=SCHEDULED" tone={s.overdue ? 'hot' : ''} icon="truck" />
        <Stat label="Open complaints" value={s.openComplaints} to="/complaints" tone={s.openComplaints ? 'hot' : ''} icon="flag" />
        <Stat label="Collected this month" value={kg(s.monthKg)} hint={`${s.toRecycle} loads to send for recycling`} to="/recycling" icon="recycle" />
        <Stat label="Vehicles free" value={s.vehiclesFree} hint={`${s.vehiclesRepair} under repair`} to="/vehicles" icon="truck" />
      </div>
      <div className="two-col top-gap">
        <div className="card">
          <div className="section-head tight"><h2>Waiting to schedule</h2><Link to="/requests?status=PENDING">Open queue</Link></div>
          {d.queue.length === 0 ? <p className="muted">The queue is empty.</p> : (
            <ul className="plain-list">
              {d.queue.map((r) => (
                <li key={r.id}>
                  <Link to={`/requests/${r.id}`}><b>{r.ref} · {r.citizenName}</b><span className="muted small">{r.wardName} · {r.address}</span></Link>
                  <Cat code={r.category} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="section-head tight"><h2>Open complaints</h2><Link to="/complaints">All complaints</Link></div>
          {d.complaints.length === 0 ? <p className="muted">No open complaints.</p> : (
            <ul className="plain-list">
              {d.complaints.map((c) => (
                <li key={c.id}><Link to={`/complaints/${c.id}`}><b>{c.typeLabel}</b><span className="muted small">{c.ref} · {c.wardName} · {shortDate(c.createdAt)}</span></Link><Badge code={c.status}>{c.statusLabel}</Badge></li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="two-col top-gap">
        <div className="card">
          <h2>Collected this month by category</h2>
          <Bars rows={d.byCategory} catKey="category" />
        </div>
        <div className="card">
          <h2>Last 7 days</h2>
          <div className="columns" role="img" aria-label="Weight collected on each of the last 7 days">
            {d.days.map((x) => (
              <div key={x.date} className="col">
                <span className="col-value">{x.kg ? Math.round(x.kg) : ''}</span>
                <span className="col-bar" style={{ height: `${(x.kg / maxDay) * 100}%` }} />
                <span className="col-label">{dayName(x.date).slice(0, 3)}</span>
              </div>
            ))}
          </div>
          <p className="muted small">Kilograms weighed at pickup.</p>
        </div>
      </div>
    </>
  );
}
