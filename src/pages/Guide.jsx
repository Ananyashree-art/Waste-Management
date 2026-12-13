// The segregation guide: which bin each item goes in. Staff can add and re-classify items.
import { useState } from 'react';
import { api, formData, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Cat, Empty, Errors, Field, LoadError, Loading, Notice, PageHead } from '../components/bits.jsx';
import { CATEGORIES } from '../../shared/labels.js';

function ItemForm({ item, onSaved, onCancel }) {
  const [errors, setErrors] = useState([]);
  async function submit(e) {
    e.preventDefault();
    setErrors([]);
    try {
      const body = formData(e.target);
      if (item) await api.put(`/guide/${item.id}`, body);
      else await api.post('/guide', body);
      onSaved(item ? `"${body.name}" updated.` : `"${body.name}" added to the guide.`);
      if (!item) e.target.reset();
    } catch (err) { setErrors(err.errors || [err.message]); }
  }
  return (
    <form className={item ? 'inline-form' : 'card inline-form accent-card'} onSubmit={submit}>
      <Errors list={errors} />
      <Field label="Item"><input name="name" defaultValue={item?.name} placeholder="e.g. Pizza box" /></Field>
      <Field label="Category">
        <select name="category" defaultValue={item?.category || ''}>
          <option value="">Choose…</option>
          {Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label} ({c.bin})</option>)}
        </select>
      </Field>
      <Field label="Tip" hint="Optional"><input name="tip" defaultValue={item?.tip} /></Field>
      <div className="row"><button className="btn btn-primary">{item ? 'Save' : 'Add item'}</button>{onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

export default function Guide() {
  const { user } = useSession();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const { data, error, loading, reload } = useApi(`/guide?${new URLSearchParams({ ...(q && { q }), ...(cat && { category: cat }) })}`);
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState(null);
  const staff = user.role !== 'CITIZEN';

  const saved = (m) => { setMsg(m); setEditing(null); reload(); };
  async function remove(it) {
    if (!window.confirm(`Remove "${it.name}" from the guide?`)) return;
    await api.post(`/guide/${it.id}/delete`);
    saved(`"${it.name}" removed.`);
  }

  const groups = Object.keys(CATEGORIES).map((c) => [c, (data?.items || []).filter((i) => i.category === c)]).filter(([, list]) => list.length);

  return (
    <>
      <PageHead title="Sorting guide" sub="Not sure which bin? Search for the item. Sorted waste can be recycled; mixed waste goes to the landfill.">
        {staff && <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add item'}</button>}
      </PageHead>
      {adding && <ItemForm onSaved={(m) => { saved(m); }} />}
      {msg && <Notice tone="ok">{msg}</Notice>}
      <div className="guide-bar">
        <input type="search" placeholder="Search, e.g. battery, bottle, peels" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the guide" />
        <div className="chips">
          <button type="button" className={`chip${cat === '' ? ' on' : ''}`} onClick={() => setCat('')}>All</button>
          {Object.entries(CATEGORIES).map(([k, c]) => <button type="button" key={k} className={`chip chip-${k}${cat === k ? ' on' : ''}`} onClick={() => setCat(cat === k ? '' : k)}>{c.short}</button>)}
        </div>
      </div>
      {loading && !data ? <Loading /> : error ? <LoadError error={error} /> : groups.length === 0 ? (
        <Empty icon="search" title="Nothing found" text="Try another word. When in doubt, keep it in the dry bin and ask your collector." />
      ) : (
        <div className="guide-grid">
          {groups.map(([c, list]) => (
            <section key={c} className={`guide-col bin-${c}`}>
              <header><Cat code={c} /><small>{CATEGORIES[c].bin} · {CATEGORIES[c].hint}</small></header>
              <ul>
                {list.map((it) => (
                  <li key={it.id}>
                    {editing === it.id ? <ItemForm item={it} onSaved={saved} onCancel={() => setEditing(null)} /> : (
                      <>
                        <div><b>{it.name}</b>{it.tip && <span className="muted small">{it.tip}</span>}</div>
                        {staff && (
                          <div className="item-actions">
                            <button type="button" className="link-btn" onClick={() => { setEditing(it.id); setMsg(null); }}>Edit</button>
                            {user.role === 'ADMIN' && <button type="button" className="link-btn danger" onClick={() => remove(it)}>Remove</button>}
                          </div>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
