// Pickup requests: the list, the citizen's request form, and one request with the actions for each role.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, formData, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Badge, Cat, Empty, Errors, Field, Icon, LoadError, Loading, Notice, PageHead, Tabs, Tracker } from '../components/bits.jsx';
import { date, dayName, kg, shortDate, stamp, ymd } from '../format.js';
import { CATEGORIES, REQUEST_STATUS, SLOTS } from '../../shared/labels.js';

export function RequestList() {
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const ward = params.get('ward') || '';
  const [q, setQ] = useState(params.get('q') || '');
  const wards = useApi('/wards');
  const qs = new URLSearchParams({ ...(status && { status }), ...(ward && { ward }), ...(params.get('q') && { q: params.get('q') }) }).toString();
  const { data, error, loading } = useApi(`/requests${qs ? `?${qs}` : ''}`);

  const set = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const title = user.role === 'CITIZEN' ? 'My requests' : user.role === 'COLLECTOR' ? 'My pickups' : 'Pickup requests';
  const counts = data?.counts || {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <>
      <PageHead title={title} sub={user.role === 'ADMIN' ? 'Schedule new requests and follow every pickup.' : user.role === 'COLLECTOR' ? 'Pickups given to you by the office.' : 'Every pickup you asked for, with its status.'}>
        {user.role === 'CITIZEN' && <Link to="/requests/new" className="btn btn-primary">Request a pickup</Link>}
      </PageHead>
      <Tabs value={status} onChange={(v) => set('status', v)} tabs={[['', 'All', total], ...Object.entries(REQUEST_STATUS).map(([k, l]) => [k, l, counts[k] || 0])]} />
      {user.role !== 'CITIZEN' && (
        <form className="filters" onSubmit={(e) => { e.preventDefault(); set('q', q.trim()); }}>
          <input type="search" placeholder="Search by request no., name or address" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          {user.role === 'ADMIN' && (
            <select value={ward} onChange={(e) => set('ward', e.target.value)} aria-label="Ward">
              <option value="">All wards</option>
              {wards.data?.wards.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.area}</option>)}
            </select>
          )}
          <button className="btn btn-outline">Search</button>
        </form>
      )}
      {loading && !data ? <Loading /> : error ? <LoadError error={error} /> : data.requests.length === 0 ? (
        <Empty title="No requests here" text={status ? 'Try another tab.' : 'Nothing to show yet.'} {...(user.role === 'CITIZEN' && { action: 'Request a pickup', to: '/requests/new' })} />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Request</th><th>Waste</th>{user.role !== 'CITIZEN' && <th>Citizen</th>}<th>Address</th><th>Pickup</th>{user.role === 'ADMIN' && <th>Collector</th>}<th>Status</th></tr></thead>
            <tbody>
              {data.requests.map((r) => (
                <tr key={r.id}>
                  <td><Link to={`/requests/${r.id}`} className="strong">{r.ref}</Link><div className="muted small">{shortDate(r.createdAt)}</div></td>
                  <td><Cat code={r.category} /></td>
                  {user.role !== 'CITIZEN' && <td>{r.citizenName}</td>}
                  <td>{r.address}<div className="muted small">{r.wardName}</div></td>
                  <td className="nowrap">{r.pickupDate ? <>{dayName(r.pickupDate)}<div className="muted small">{r.slotLabel}</div></> : <span className="muted">Not yet</span>}</td>
                  {user.role === 'ADMIN' && <td>{r.collectorName || <span className="muted">-</span>}</td>}
                  <td><Badge code={r.status}>{r.statusLabel}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// big tick-box cards for choosing the bin
function CategoryPicker({ value, onChange }) {
  return (
    <fieldset className="cat-pick">
      <legend className="field-label">Type of waste</legend>
      {Object.entries(CATEGORIES).map(([code, c]) => (
        <label key={code} className={`cat-card bin-${code}${value === code ? ' on' : ''}`}>
          <input type="radio" name="category" value={code} checked={value === code} onChange={() => onChange(code)} />
          <span className="cat-dot" aria-hidden="true" />
          <b>{c.label}</b>
          <small>{c.hint}</small>
        </label>
      ))}
    </fieldset>
  );
}

export function NewRequest() {
  const { user } = useSession();
  const wards = useApi('/wards');
  const [category, setCategory] = useState('');
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      const out = await api.post('/requests', formData(e.target));
      navigate(`/requests/${out.request.id}?new=1`);
    } catch (err) {
      setErrors(err.errors || [err.message]);
      setBusy(false);
      window.scrollTo(0, 0);
    }
  }

  return (
    <>
      <PageHead title="Request a pickup" sub="Tell us what to collect and where. The ward office gives it a date, time slot and collector." />
      <form className="card form-card" onSubmit={submit} noValidate>
        <Errors list={errors} />
        <CategoryPicker value={category} onChange={setCategory} />
        <div className="grid2">
          <Field label="Ward">
            <select name="wardId" defaultValue={user.wardId || ''} key={wards.data ? 'w' : 'x'}>
              <option value="">Choose…</option>
              {wards.data?.wards.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.area}</option>)}
            </select>
          </Field>
          <Field label="Approximate weight (kg)" hint="Optional. A full kitchen bucket is about 5 kg."><input name="approxKg" type="number" min="0.1" step="0.1" /></Field>
          <Field label="Pickup address" wide><input name="address" defaultValue={user.address} /></Field>
          <Field label="Landmark" hint="Optional"><input name="landmark" placeholder="e.g. opposite the park gate" /></Field>
          <Field label="Preferred date" hint="Optional. Monday to Saturday."><input name="preferredDate" type="date" min={ymd()} max={ymd(30)} /></Field>
          <Field label="Preferred time slot">
            <select name="preferredSlot" defaultValue="">
              <option value="">Any time</option>
              {Object.entries(SLOTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="What is it?" wide><textarea name="description" rows={3} placeholder="e.g. Old newspapers and cartons, tied in two bundles" /></Field>
        </div>
        <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Submit request'}</button><Link to="/requests" className="btn btn-ghost">Cancel</Link></div>
      </form>
    </>
  );
}

export function RequestDetail() {
  const { id } = useParams();
  const { user } = useSession();
  const [params] = useSearchParams();
  const { data, error, loading, reload } = useApi(`/requests/${id}`);
  const [msg, setMsg] = useState(params.get('new') ? ['ok', 'Request submitted. You will get a notification when it is scheduled.'] : null);
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} />;
  const r = data.request;
  const done = (text) => { setMsg(['ok', text]); reload(); window.scrollTo(0, 0); };

  return (
    <>
      <PageHead eyebrow={<Link to="/requests">← {user.role === 'CITIZEN' ? 'My requests' : 'Requests'}</Link>} title={r.ref} sub={`${r.categoryLabel} · submitted ${stamp(r.createdAt)}`}>
        <Badge code={r.status}>{r.statusLabel}</Badge>
      </PageHead>
      {msg && <Notice tone={msg[0]}>{msg[1]}</Notice>}
      <Tracker status={r.status} />
      <div className="two-col top-gap">
        <div className="card">
          <h2>Details</h2>
          <dl className="facts">
            <dt>Waste</dt><dd><Cat code={r.category} /></dd>
            <dt>What</dt><dd>{r.description}</dd>
            <dt>Address</dt><dd>{r.address}{r.landmark && <div className="muted small">{r.landmark}</div>}</dd>
            <dt>Ward</dt><dd>{r.wardName}</dd>
            {r.approxKg != null && <><dt>Approx. weight</dt><dd>{kg(r.approxKg)}</dd></>}
            {r.preferredDate && <><dt>Preferred</dt><dd>{dayName(r.preferredDate)}{r.preferredSlot && ` · ${SLOTS[r.preferredSlot].label}`}</dd></>}
            {user.role !== 'CITIZEN' && <><dt>Citizen</dt><dd>{r.citizenName} · {r.citizenPhone}</dd></>}
            {r.pickupDate && <><dt>Pickup</dt><dd><b>{dayName(r.pickupDate)}</b> · {r.slotLabel}</dd></>}
            {r.collectorName && <><dt>Collector</dt><dd>{r.collectorName}{user.role !== 'COLLECTOR' && ` · ${r.collectorPhone}`}</dd></>}
            {r.vehicleNo && <><dt>Vehicle</dt><dd>{r.vehicleNo}</dd></>}
            {r.note && <><dt>Note</dt><dd>{r.note}</dd></>}
          </dl>
          {data.lines.length > 0 && (
            <>
              <h3>Weighed at pickup</h3>
              <ul className="weigh-list">
                {data.lines.map((l) => <li key={l.id}><Cat code={l.category} /><b>{kg(l.kg)}</b>{l.recycleStatus && <span className="muted small">{l.ref}</span>}</li>)}
              </ul>
            </>
          )}
        </div>
        <div className="stack">
          {user.role === 'ADMIN' && ['PENDING', 'SCHEDULED'].includes(r.status) && <SchedulePanel r={r} onDone={done} />}
          {user.role === 'COLLECTOR' && r.status === 'SCHEDULED' && <CollectPanel r={r} onDone={done} />}
          {user.role === 'CITIZEN' && <CitizenActions r={r} onDone={done} />}
          {user.role === 'ADMIN' && ['PENDING', 'SCHEDULED'].includes(r.status) && <CancelPanel r={r} onDone={done} admin />}
          <div className="card">
            <h2>History</h2>
            <ol className="timeline">
              {data.log.map((l) => (
                <li key={l.id} className={`tl-${l.status}`}><b>{l.text}</b><span className="muted small">{stamp(l.at)}{l.by ? ` · ${l.by}` : ''}</span></li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </>
  );
}

function SchedulePanel({ r, onDone }) {
  const [day, setDay] = useState(r.pickupDate || r.preferredDate || '');
  const [slot, setSlot] = useState(r.slot || r.preferredSlot || '');
  const [collectorId, setCollectorId] = useState(r.collectorId ? String(r.collectorId) : '');
  const [vehicleId, setVehicleId] = useState(r.vehicleId ? String(r.vehicleId) : '');
  const [opts, setOpts] = useState(null);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api.get(`/requests/${r.id}/options${day ? `?date=${day}` : ''}`).then((o) => {
      if (!live) return;
      setOpts(o);
      if (!collectorId && o.collectors[0]?.sameWard) setCollectorId(String(o.collectors[0].id));
    }).catch(() => {});
    return () => { live = false; };
  }, [r.id, day]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      await api.post(`/requests/${r.id}/schedule`, { date: day, slot, collectorId, vehicleId });
      onDone(r.status === 'SCHEDULED' ? 'Pickup rescheduled. The citizen and collector have been told.' : 'Pickup scheduled. The citizen and collector have been told.');
    } catch (err) { setErrors(err.errors || [err.message]); }
    setBusy(false);
  }

  const chosen = opts?.collectors.find((c) => String(c.id) === collectorId);
  return (
    <form className="card accent-card" onSubmit={save}>
      <h2>{r.status === 'SCHEDULED' ? 'Reschedule' : 'Schedule this pickup'}</h2>
      <Errors list={errors} />
      <Field label="Pickup date" hint="Monday to Saturday, up to 30 days ahead."><input type="date" value={day} min={ymd()} max={ymd(30)} onChange={(e) => setDay(e.target.value)} /></Field>
      <Field label="Collector">
        <select value={collectorId} onChange={(e) => setCollectorId(e.target.value)}>
          <option value="">Choose…</option>
          {opts?.collectors.map((c) => <option key={c.id} value={c.id}>{c.name}{c.sameWard ? ' (this ward)' : ''}</option>)}
        </select>
      </Field>
      <fieldset className="slot-pick">
        <legend className="field-label">Time slot {chosen && day && <span className="muted small">· pickups {chosen.name.split(' ')[0]} already has</span>}</legend>
        {Object.entries(SLOTS).map(([k, s]) => {
          const used = chosen ? chosen.load[k] : 0;
          const full = chosen && used >= opts.capacity;
          return (
            <label key={k} className={`slot${slot === k ? ' on' : ''}${full ? ' full' : ''}`}>
              <input type="radio" name="slot" value={k} checked={slot === k} onChange={() => setSlot(k)} />
              <span>{s.label}</span>
              {chosen && day && <small>{used}/{opts.capacity}{full ? ' full' : ''}</small>}
            </label>
          );
        })}
      </fieldset>
      <Field label="Vehicle" hint="Optional for small pickups done on foot.">
        <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
          <option value="">No vehicle</option>
          {opts?.vehicles.map((v) => <option key={v.id} value={v.id}>{v.regNo} · {v.kind} · {v.capacityKg} kg</option>)}
        </select>
      </Field>
      <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving…' : r.status === 'SCHEDULED' ? 'Save new schedule' : 'Schedule pickup'}</button>
    </form>
  );
}

function CollectPanel({ r, onDone }) {
  const [weights, setWeights] = useState({ [r.category]: '' });
  const [mode, setMode] = useState('collect');
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const due = r.pickupDate <= ymd();

  async function collect(e) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      const lines = Object.entries(weights).map(([category, v]) => ({ category, kg: v }));
      await api.post(`/requests/${r.id}/collect`, { lines, note: formData(e.target).note });
      onDone('Marked as collected. Recyclable weight has gone to the recycling list.');
    } catch (err) { setErrors(err.errors || [err.message]); }
    setBusy(false);
  }
  async function missed(e) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      await api.post(`/requests/${r.id}/missed`, formData(e.target));
      onDone('Reported. The office will schedule it again.');
    } catch (err) { setErrors(err.errors || [err.message]); }
    setBusy(false);
  }

  if (!due) return <div className="card"><h2>Pickup on {dayName(r.pickupDate)}</h2><p className="muted">You can mark it done on the day of the pickup.</p></div>;
  return (
    <div className="card accent-card">
      <Tabs value={mode} onChange={setMode} tabs={[['collect', 'Mark collected'], ['missed', 'Could not collect']]} />
      <Errors list={errors} />
      {mode === 'collect' ? (
        <form onSubmit={collect}>
          <p className="muted small">Weigh each kind of waste separately. Add a row if the bags held another kind too.</p>
          {Object.keys(weights).map((c) => (
            <div key={c} className="weigh-row">
              <Cat code={c} />
              <input type="number" min="0.1" step="0.1" placeholder="kg" aria-label={`${CATEGORIES[c].label} in kg`} value={weights[c]} onChange={(e) => setWeights({ ...weights, [c]: e.target.value })} />
              {c !== r.category ? <button type="button" className="link-btn" onClick={() => { const w = { ...weights }; delete w[c]; setWeights(w); }}>Remove</button> : <span />}
            </div>
          ))}
          <div className="add-cats">
            {Object.keys(CATEGORIES).filter((c) => !(c in weights)).map((c) => (
              <button type="button" key={c} className="chip" onClick={() => setWeights({ ...weights, [c]: '' })}>+ {CATEGORIES[c].short}</button>
            ))}
          </div>
          <Field label="Note" hint="Optional"><input name="note" placeholder="e.g. bags were well sorted" /></Field>
          <button className="btn btn-primary btn-block" disabled={busy}>Mark as collected</button>
        </form>
      ) : (
        <form onSubmit={missed}>
          <Field label="Why could it not be collected?"><input name="reason" placeholder="e.g. Gate locked, nobody at home" /></Field>
          <button className="btn btn-outline btn-block" disabled={busy}>Send back to the office</button>
        </form>
      )}
    </div>
  );
}

function CancelPanel({ r, onDone, admin }) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState([]);
  async function cancel(e) {
    e.preventDefault();
    try {
      await api.post(`/requests/${r.id}/cancel`, admin ? formData(e.target) : {});
      onDone('Request cancelled.');
    } catch (err) { setErrors(err.errors || [err.message]); }
  }
  if (!open) return <button type="button" className="btn btn-ghost danger" onClick={() => setOpen(true)}>Cancel this request…</button>;
  return (
    <form className="card" onSubmit={cancel}>
      <h3>Cancel {r.ref}?</h3>
      <Errors list={errors} />
      {admin && <Field label="Reason (sent to the citizen)"><input name="reason" /></Field>}
      <div className="row"><button className="btn btn-danger">Yes, cancel it</button><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Keep it</button></div>
    </form>
  );
}

function CitizenActions({ r, onDone }) {
  return (
    <div className="card">
      <h2>{r.status === 'PENDING' ? 'Waiting for a date' : r.status === 'SCHEDULED' ? 'Get ready' : r.status === 'COLLECTED' ? 'Done' : 'Cancelled'}</h2>
      <p className="muted">
        {r.status === 'PENDING' && 'The ward office will give this request a date and time slot. You will get a notification.'}
        {r.status === 'SCHEDULED' && `Keep the waste sorted and ready by the gate on ${date(r.pickupDate)}, ${r.slotLabel}.`}
        {r.status === 'COLLECTED' && `Collected on ${date(r.collectedAt)}. Thank you for sorting your waste.`}
        {r.status === 'CANCELLED' && 'This request will not be collected.'}
      </p>
      <div className="row">
        {r.status === 'PENDING' && <CancelPanel r={r} onDone={onDone} />}
        {['SCHEDULED', 'COLLECTED', 'PENDING'].includes(r.status) && <Link to={`/complaints/new?request=${r.id}`} className="btn btn-outline btn-sm"><Icon name="flag" className="mini" /> Report a problem</Link>}
      </div>
    </div>
  );
}
