// Collection vehicles: add, edit, send for repair.
import { useState } from 'react';
import { api, formData, useApi } from '../api.js';
import { Badge, Empty, Errors, Field, Icon, LoadError, Loading, Notice, PageHead } from '../components/bits.jsx';
import { VEHICLE_KINDS, VEHICLE_STATUS } from '../../shared/labels.js';

function VehicleForm({ v, wards, onSaved, onCancel }) {
  const [errors, setErrors] = useState([]);
  async function submit(e) {
    e.preventDefault();
    setErrors([]);
    try {
      const body = formData(e.target);
      const out = v ? await api.put(`/vehicles/${v.id}`, body) : await api.post('/vehicles', body);
      onSaved(`${out.vehicle.regNo} saved.${out.freed ? ` It was taken off ${out.freed} upcoming pickup(s).` : ''}`);
    } catch (err) { setErrors(err.errors || [err.message]); }
  }
  return (
    <form className="card accent-card" onSubmit={submit}>
      <h2>{v ? `Edit ${v.regNo}` : 'Add a vehicle'}</h2>
      <Errors list={errors} />
      <div className="grid3">
        <Field label="Registration no."><input name="regNo" defaultValue={v?.regNo} placeholder="WB 26 K 4471" /></Field>
        <Field label="Type">
          <select name="kind" defaultValue={v?.kind || ''}>
            <option value="">Choose…</option>
            {Object.entries(VEHICLE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Capacity (kg)"><input name="capacityKg" type="number" min="50" defaultValue={v?.capacityKg} /></Field>
        <Field label="Home ward">
          <select name="wardId" defaultValue={v?.wardId || ''}>
            <option value="">Any ward</option>
            {wards.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.area}</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select name="status" defaultValue={v?.status || 'AVAILABLE'}>
            {Object.entries(VEHICLE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Notes"><input name="notes" defaultValue={v?.notes} /></Field>
      </div>
      <div className="row"><button className="btn btn-primary">Save vehicle</button><button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export default function Vehicles() {
  const { data, error, loading, reload } = useApi('/vehicles');
  const wards = useApi('/wards');
  const [editing, setEditing] = useState(null); // 'new' or a vehicle
  const [msg, setMsg] = useState(null);
  const saved = (m) => { setMsg(m); setEditing(null); reload(); };

  return (
    <>
      <PageHead title="Vehicles" sub="Trucks and carts used for pickups. A vehicle under repair cannot be given a pickup.">
        <button type="button" className="btn btn-primary" onClick={() => { setEditing('new'); setMsg(null); }}>Add vehicle</button>
      </PageHead>
      {msg && <Notice tone="ok">{msg}</Notice>}
      {editing && <VehicleForm v={editing === 'new' ? null : editing} wards={wards.data?.wards || []} onSaved={saved} onCancel={() => setEditing(null)} />}
      {loading && !data ? <Loading /> : error ? <LoadError error={error} /> : data.vehicles.length === 0 ? <Empty icon="truck" title="No vehicles yet" /> : (
        <div className="vehicle-grid">
          {data.vehicles.map((v) => (
            <div key={v.id} className={`vehicle v-${v.status}`}>
              <div className="vehicle-top"><Icon name="truck" /><Badge code={v.status}>{v.statusLabel}</Badge></div>
              <b className="plate">{v.regNo}</b>
              <span>{v.kindLabel} · {v.capacityKg.toLocaleString('en-IN')} kg</span>
              <span className="muted small">{v.wardName ? `${v.wardName}` : 'Any ward'} · {v.tripsThisWeek} trip slots this week</span>
              {v.notes && <span className="muted small">{v.notes}</span>}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEditing(v); setMsg(null); window.scrollTo(0, 0); }}>Edit</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
