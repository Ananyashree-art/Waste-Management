// Waste collection summary for a date range, printable.
import { useState } from 'react';
import { api } from '../api.js';
import { Badge, Cat, Errors, Field, Notice, PageHead, Stat } from '../components/bits.jsx';
import { date, kg, ymd } from '../format.js';
import { CORP, REQUEST_STATUS, COMPLAINT_STATUS } from '../../shared/labels.js';

const monthStart = () => `${ymd().slice(0, 8)}01`;

export default function Reports() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(ymd());
  const [rep, setRep] = useState(null);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);

  async function run(e) {
    e?.preventDefault();
    setBusy(true);
    setErrors([]);
    try { setRep(await api.get(`/reports?from=${from}&to=${to}`)); } catch (err) { setRep(null); setErrors(err.errors || [err.message]); }
    setBusy(false);
  }
  const quick = (a, b) => { setFrom(a); setTo(b); };

  return (
    <>
      <PageHead title="Reports" sub="Waste collection summary: requests, weight by category, recycling and complaints." />
      <form className="card report-form no-print" onSubmit={run}>
        <Field label="Report type"><select defaultValue="summary"><option value="summary">Waste collection summary</option></select></Field>
        <Field label="From"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Generate report'}</button>
        <div className="chips">
          <button type="button" className="chip" onClick={() => quick(ymd(-6), ymd())}>Last 7 days</button>
          <button type="button" className="chip" onClick={() => quick(monthStart(), ymd())}>This month</button>
          <button type="button" className="chip" onClick={() => quick(ymd(-29), ymd())}>Last 30 days</button>
        </div>
      </form>
      <Errors list={errors} />
      {rep && (rep.empty ? (
        <Notice tone="info">No data available for {date(rep.from)} to {date(rep.to)}. Try a wider date range.</Notice>
      ) : (
        <article className="report">
          <header className="report-head">
            <div>
              <div className="eyebrow">{CORP}</div>
              <h2>Waste collection summary</h2>
              <p className="muted">{date(rep.from)} to {date(rep.to)}</p>
            </div>
            <button type="button" className="btn btn-outline no-print" onClick={() => window.print()}>Print</button>
          </header>
          <div className="stats">
            <Stat label="Requests received" value={rep.requestTotal} icon="clock" />
            <Stat label="Waste collected" value={kg(rep.collectedKg)} icon="truck" />
            <Stat label="Recycled" value={kg(rep.recycling.find((x) => x.status === 'RECYCLED').kg)} icon="recycle" />
            <Stat label="Complaints" value={rep.complaintTotal} icon="flag" />
          </div>
          <div className="two-col">
            <section>
              <h3>Requests by status</h3>
              <table className="table compact"><tbody>
                {Object.entries(rep.requests).map(([k, n]) => <tr key={k}><td><Badge code={k}>{REQUEST_STATUS[k]}</Badge></td><td className="num">{n}</td></tr>)}
              </tbody></table>
            </section>
            <section>
              <h3>Recycling status</h3>
              <table className="table compact"><thead><tr><th>Status</th><th className="num">Records</th><th className="num">Weight</th></tr></thead><tbody>
                {rep.recycling.map((x) => <tr key={x.status}><td><Badge code={x.status === 'COLLECTED' ? 'PENDING' : x.status}>{x.label}</Badge></td><td className="num">{x.records}</td><td className="num">{kg(x.kg)}</td></tr>)}
              </tbody></table>
            </section>
          </div>
          <h3>By waste category</h3>
          <table className="table compact">
            <thead><tr><th>Category</th><th className="num">Requests</th><th className="num">Pickups weighed</th><th className="num">Weight</th><th className="share">Share</th></tr></thead>
            <tbody>{rep.categories.map((c) => (
              <tr key={c.category}><td><Cat code={c.category} /></td><td className="num">{c.requests}</td><td className="num">{c.pickups}</td><td className="num">{kg(c.kg)}</td>
                <td className="share"><span className="bar-track"><span className={`bar-fill fill-${c.category}`} style={{ width: `${rep.collectedKg ? (c.kg / rep.collectedKg) * 100 : 0}%` }} /></span></td></tr>
            ))}</tbody>
          </table>
          <h3>By ward</h3>
          <table className="table compact">
            <thead><tr><th>Ward</th><th className="num">Requests</th><th className="num">Collected</th><th className="num">Weight</th><th className="num">Complaints</th></tr></thead>
            <tbody>{rep.wards.map((w) => <tr key={w.name}><td>{w.name}</td><td className="num">{w.requests}</td><td className="num">{w.collected}</td><td className="num">{kg(w.kg)}</td><td className="num">{w.complaints}</td></tr>)}</tbody>
          </table>
          <h3>Complaints</h3>
          <div className="two-col">
            <table className="table compact"><tbody>{Object.entries(rep.complaints).map(([k, n]) => <tr key={k}><td><Badge code={k}>{COMPLAINT_STATUS[k]}</Badge></td><td className="num">{n}</td></tr>)}</tbody></table>
            <table className="table compact"><tbody>{rep.complaintTypes.length ? rep.complaintTypes.map((t) => <tr key={t.type}><td>{t.label}</td><td className="num">{t.count}</td></tr>) : <tr><td className="muted">No complaints in this range.</td></tr>}</tbody></table>
          </div>
          <p className="muted small">Generated {date(ymd())}. Weights are as entered by collectors at pickup.</p>
        </article>
      ))}
    </>
  );
}
