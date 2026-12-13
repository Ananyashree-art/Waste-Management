// Accounts: citizens who registered, plus staff made here. Switch accounts on or off and unlock sign-in.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formData, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Avatar, Badge, Errors, Field, LoadError, Loading, Notice, PageHead, Tabs } from '../components/bits.jsx';
import { shortDate, stamp } from '../format.js';
import { ROLES } from '../../shared/labels.js';

function StaffForm({ wards, onSaved, onCancel }) {
  const [errors, setErrors] = useState([]);
  const [role, setRole] = useState('COLLECTOR');
  async function submit(e) {
    e.preventDefault();
    setErrors([]);
    try {
      const out = await api.post('/people', formData(e.target));
      onSaved(`Account made for ${out.person.name}. Share the email and starting password with them.`);
    } catch (err) { setErrors(err.errors || [err.message]); }
  }
  return (
    <form className="card accent-card" onSubmit={submit}>
      <h2>New staff account</h2>
      <Errors list={errors} />
      <div className="grid3">
        <Field label="Role">
          <select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="COLLECTOR">Waste collector</option>
            <option value="ADMIN">Administrator</option>
          </select>
        </Field>
        <Field label="Full name"><input name="name" /></Field>
        <Field label="Email"><input name="email" type="email" /></Field>
        <Field label="Mobile number"><input name="phone" maxLength={10} inputMode="numeric" /></Field>
        {role === 'COLLECTOR' && (
          <Field label="Ward">
            <select name="wardId" defaultValue="">
              <option value="">Choose…</option>
              {wards.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.area}</option>)}
            </select>
          </Field>
        )}
        <Field label="Starting password" hint="8+ characters, a letter and a number."><input name="password" type="text" autoComplete="off" /></Field>
      </div>
      <div className="row"><button className="btn btn-primary">Create account</button><button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export function People() {
  const { user } = useSession();
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const { data, error, loading, reload } = useApi(`/people?${new URLSearchParams({ ...(role && { role }), ...(q && { q }) })}`);
  const wards = useApi('/wards');
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState(null);

  async function change(p, body, text) {
    try {
      const out = await api.put(`/people/${p.id}`, body);
      setMsg(['ok', `${text}${out.moved ? ` ${out.moved} upcoming pickup(s) went back to the queue.` : ''}`]);
      reload();
    } catch (err) { setMsg(['bad', err.errors.join(' ')]); }
  }

  return (
    <>
      <PageHead title="People" sub="Citizens register themselves. Collectors and administrators are added here.">
        <Link to="/activity" className="btn btn-ghost">Activity log</Link>
        <button type="button" className="btn btn-primary" onClick={() => { setAdding(!adding); setMsg(null); }}>{adding ? 'Close' : 'Add staff'}</button>
      </PageHead>
      {adding && <StaffForm wards={wards.data?.wards || []} onSaved={(m) => { setMsg(['ok', m]); setAdding(false); reload(); }} onCancel={() => setAdding(false)} />}
      {msg && <Notice tone={msg[0]}>{msg[1]}</Notice>}
      <Tabs value={role} onChange={setRole} tabs={[['', 'Everyone'], ...Object.entries(ROLES).map(([k, l]) => [k, `${l}s`])]} />
      <div className="filters"><input type="search" placeholder="Search by name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" /></div>
      {loading && !data ? <Loading /> : error ? <LoadError error={error} /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Role</th><th>Contact</th><th>Ward</th><th>Requests</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.people.map((p) => (
                <tr key={p.id} className={p.active ? '' : 'faded'}>
                  <td><div className="row nowrap"><Avatar name={p.name} size="sm" /><div><b>{p.name}</b><div className="muted small">since {shortDate(p.createdAt)}</div></div></div></td>
                  <td>{p.roleLabel}</td>
                  <td>{p.email}<div className="muted small">{p.phone}</div></td>
                  <td>{p.wardName || <span className="muted">-</span>}</td>
                  <td>{p.requests}</td>
                  <td>{p.active ? (p.locked ? <Badge tone="wait">Locked</Badge> : <Badge tone="ok">Active</Badge>) : <Badge tone="plain">Off</Badge>}</td>
                  <td className="nowrap">
                    {p.locked && <button type="button" className="link-btn" onClick={() => change(p, { unlock: true }, `${p.name} can sign in again.`)}>Unlock</button>}
                    {p.id !== user.id && (p.active
                      ? <button type="button" className="link-btn danger" onClick={() => window.confirm(`Switch off ${p.name}'s account?`) && change(p, { active: false }, `${p.name} switched off.`)}>Switch off</button>
                      : <button type="button" className="link-btn" onClick={() => change(p, { active: true }, `${p.name} switched on.`)}>Switch on</button>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function Activity() {
  const { data, error, loading } = useApi('/activity');
  return (
    <>
      <PageHead eyebrow={<Link to="/people">← People</Link>} title="Activity log" sub="The last 100 actions in the system." />
      {loading && !data ? <Loading /> : error ? <LoadError error={error} /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead>
          <tbody>{data.activity.map((a) => <tr key={a.id}><td className="nowrap muted">{stamp(a.at)}</td><td>{a.who}</td><td>{a.action}</td><td className="muted">{a.detail}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}
