// Recycling records: recyclable weight from each pickup, moved from Collected to Sent for recycling to Recycled.
import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formData, useApi } from '../api.js';
import { Badge, Cat, Empty, Errors, Field, LoadError, Loading, Notice, PageHead, Tabs } from '../components/bits.jsx';
import { kg, shortDate } from '../format.js';
import { RECYCLE_ORDER, RECYCLE_STATUS } from '../../shared/labels.js';

export default function Recycling() {
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useApi(`/recycling${status ? `?status=${status}` : ''}`);
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState(null);
  const [errors, setErrors] = useState([]);

  async function save(e, rec) {
    e.preventDefault();
    setErrors([]);
    try {
      await api.put(`/recycling/${rec.id}`, formData(e.target));
      setMsg(`${rec.ref} saved.`);
      setOpen(null);
      reload();
    } catch (err) { setErrors(err.errors || [err.message]); }
  }

  return (
    <>
      <PageHead title="Recycling" sub="Recyclable and e-waste weight from every pickup, until it reaches a recycling unit." />
      {data && (
        <div className="pipeline">
          {RECYCLE_ORDER.map((s, i) => (
            <button type="button" key={s} className={`pipe pipe-${s}${status === s ? ' on' : ''}`} onClick={() => setStatus(status === s ? '' : s)}>
              <span className="pipe-step">{i + 1}</span>
              <span><b>{RECYCLE_STATUS[s]}</b><small>{data.totals[s].count} record{data.totals[s].count === 1 ? '' : 's'} · {kg(data.totals[s].kg)}</small></span>
            </button>
          ))}
        </div>
      )}
      <Tabs value={status} onChange={setStatus} tabs={[['', 'All'], ...RECYCLE_ORDER.map((s) => [s, RECYCLE_STATUS[s]])]} />
      {msg && <Notice tone="ok">{msg}</Notice>}
      {loading && !data ? <Loading /> : error ? <LoadError error={error} /> : data.records.length === 0 ? (
        <Empty icon="recycle" title="No records here" text="Recyclable weight appears here when a collector marks a pickup done." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Record</th><th>Category</th><th>Quantity</th><th>From</th><th>Status</th><th>Recycling unit</th><th /></tr></thead>
            <tbody>
              {data.records.map((k) => (
                <Fragment key={k.id}>
                  <tr className={open === k.id ? 'open-row' : ''}>
                    <td className="strong">{k.ref}</td>
                    <td><Cat code={k.category} /></td>
                    <td className="nowrap"><b>{kg(k.kg)}</b></td>
                    <td><Link to={`/requests/${k.requestId}`}>{k.requestRef}</Link><div className="muted small">{k.wardName} · {shortDate(k.pickupDate)}</div></td>
                    <td><Badge code={k.status} tone={k.status === 'COLLECTED' ? 'wait' : undefined}>{k.statusLabel}</Badge></td>
                    <td className="muted">{k.recycler || '-'}</td>
                    <td>{k.status !== 'RECYCLED' && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setOpen(open === k.id ? null : k.id); setErrors([]); setMsg(null); }}>{open === k.id ? 'Close' : 'Update'}</button>}</td>
                  </tr>
                  {open === k.id && (
                    <tr className="form-row">
                      <td colSpan={7}>
                        <form className="inline-form" onSubmit={(e) => save(e, k)}>
                          <Errors list={errors} />
                          <Field label="Quantity (kg)"><input name="kg" type="number" step="0.1" defaultValue={k.kg} /></Field>
                          <Field label="Processing status">
                            <select name="status" defaultValue={k.status}>
                              {RECYCLE_ORDER.slice(RECYCLE_ORDER.indexOf(k.status)).map((s) => <option key={s} value={s}>{RECYCLE_STATUS[s]}</option>)}
                            </select>
                          </Field>
                          <Field label="Recycling unit"><input name="recycler" defaultValue={k.recycler || (k.category === 'EWASTE' ? 'Authorised e-waste recycler (sample)' : 'Ward material recovery facility')} /></Field>
                          <button className="btn btn-primary">Save</button>
                        </form>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
