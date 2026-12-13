// Complaints: list, the citizen's form, and one complaint with the office reply.
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, formData, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Badge, Empty, Errors, Field, LoadError, Loading, Notice, PageHead, Tabs } from '../components/bits.jsx';
import { shortDate, stamp } from '../format.js';
import { COMPLAINT_STATUS, COMPLAINT_TYPES } from '../../shared/labels.js';

export function ComplaintList() {
  const { user } = useSession();
  const [status, setStatus] = useState('');
  const { data, error, loading } = useApi(`/complaints${status ? `?status=${status}` : ''}`);
  const counts = data?.counts || {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <>
      <PageHead title={user.role === 'CITIZEN' ? 'My complaints' : 'Complaints'} sub={user.role === 'CITIZEN' ? 'Problems you reported and the office reply.' : 'Reply to citizens and close complaints once fixed.'}>
        {user.role === 'CITIZEN' && <Link to="/complaints/new" className="btn btn-primary">Report a problem</Link>}
      </PageHead>
      <Tabs value={status} onChange={setStatus} tabs={[['', 'All', total], ...Object.entries(COMPLAINT_STATUS).map(([k, l]) => [k, l, counts[k] || 0])]} />
      {loading && !data ? <Loading /> : error ? <LoadError error={error} /> : data.complaints.length === 0 ? (
        <Empty icon="flag" title="No complaints here" text="Nothing to show in this tab." {...(user.role === 'CITIZEN' && { action: 'Report a problem', to: '/complaints/new' })} />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Complaint</th><th>About</th>{user.role === 'ADMIN' && <th>Citizen</th>}<th>Where</th><th>Raised</th><th>Status</th></tr></thead>
            <tbody>
              {data.complaints.map((c) => (
                <tr key={c.id}>
                  <td><Link to={`/complaints/${c.id}`} className="strong">{c.ref}</Link></td>
                  <td>{c.typeLabel}<div className="muted small clip">{c.description}</div></td>
                  {user.role === 'ADMIN' && <td>{c.citizenName}</td>}
                  <td>{c.location}<div className="muted small">{c.wardName}</div></td>
                  <td className="nowrap">{shortDate(c.createdAt)}</td>
                  <td><Badge code={c.status}>{c.statusLabel}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function NewComplaint() {
  const { user } = useSession();
  const [params] = useSearchParams();
  const request = params.get('request');
  const wards = useApi('/wards');
  const mine = useApi('/requests');
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      const out = await api.post('/complaints', formData(e.target));
      navigate(`/complaints/${out.complaint.id}?new=1`);
    } catch (err) {
      setErrors(err.errors || [err.message]);
      setBusy(false);
      window.scrollTo(0, 0);
    }
  }

  return (
    <>
      <PageHead title="Report a problem" sub="Missed pickup, an overflowing bin or dumping in your area. The ward office replies here." />
      <form className="card form-card" onSubmit={submit} noValidate>
        <Errors list={errors} />
        <div className="grid2">
          <Field label="What is the problem?">
            <select name="type" defaultValue={request ? 'MISSED' : ''}>
              <option value="">Choose…</option>
              {Object.entries(COMPLAINT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Ward">
            <select name="wardId" defaultValue={user.wardId || ''} key={wards.data ? 'w' : 'x'}>
              <option value="">Choose…</option>
              {wards.data?.wards.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.area}</option>)}
            </select>
          </Field>
          <Field label="Location" wide><input name="location" placeholder="e.g. Near community dustbin, BF block" /></Field>
          <Field label="Related pickup request" hint="Optional" wide>
            <select name="requestId" defaultValue={request || ''} key={mine.data ? 'm' : 'x'}>
              <option value="">None</option>
              {mine.data?.requests.map((r) => <option key={r.id} value={r.id}>{r.ref} · {r.categoryLabel} · {r.statusLabel}</option>)}
            </select>
          </Field>
          <Field label="Describe it" wide><textarea name="description" rows={4} placeholder="What happened, since when, anything that helps the team find it" /></Field>
        </div>
        <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Submit complaint'}</button><Link to="/complaints" className="btn btn-ghost">Cancel</Link></div>
      </form>
    </>
  );
}

export function ComplaintDetail() {
  const { id } = useParams();
  const { user } = useSession();
  const [params] = useSearchParams();
  const { data, error, loading, reload } = useApi(`/complaints/${id}`);
  const [msg, setMsg] = useState(params.get('new') ? ['ok', 'Complaint registered. You will get a notification when the office replies.'] : null);
  const [errors, setErrors] = useState([]);
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} />;
  const c = data.complaint;

  async function update(e) {
    e.preventDefault();
    setErrors([]);
    try {
      await api.put(`/complaints/${c.id}`, formData(e.target));
      setMsg(['ok', 'Saved. The citizen has been told.']);
      reload();
    } catch (err) { setErrors(err.errors || [err.message]); }
  }

  return (
    <>
      <PageHead eyebrow={<Link to="/complaints">← Complaints</Link>} title={c.ref} sub={`${c.typeLabel} · raised ${stamp(c.createdAt)}`}>
        <Badge code={c.status}>{c.statusLabel}</Badge>
      </PageHead>
      {msg && <Notice tone={msg[0]}>{msg[1]}</Notice>}
      <div className="two-col">
        <div className="card">
          <h2>Complaint</h2>
          <dl className="facts">
            <dt>About</dt><dd>{c.typeLabel}</dd>
            <dt>Where</dt><dd>{c.location}<div className="muted small">{c.wardName}</div></dd>
            <dt>Details</dt><dd>{c.description}</dd>
            {c.requestId && <><dt>Pickup</dt><dd><Link to={`/requests/${c.requestId}`}>{c.requestRef}</Link></dd></>}
            {user.role === 'ADMIN' && <><dt>Citizen</dt><dd>{c.citizenName} · {c.citizenPhone}</dd></>}
          </dl>
        </div>
        <div className="stack">
          <div className="card reply">
            <h2>Office reply</h2>
            {c.response ? <><p>{c.response}</p><p className="muted small">{c.handledBy} · {stamp(c.updatedAt)}</p></> : <p className="muted">No reply yet.</p>}
          </div>
          {user.role === 'ADMIN' && (
            <form className="card accent-card" onSubmit={update}>
              <h2>Update</h2>
              <Errors list={errors} />
              <Field label="Status">
                <select name="status" defaultValue={c.status}>
                  {Object.entries(COMPLAINT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
              <Field label="Reply to the citizen" hint="Needed before marking it resolved or rejected."><textarea name="response" rows={3} defaultValue={c.response} /></Field>
              <button className="btn btn-primary">Save and notify</button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
