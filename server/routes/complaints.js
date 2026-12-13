// Complaints: a citizen reports a problem and follows it; the administrator answers and moves it along.
import express from 'express';
import { now } from '../db.js';
import { needLogin, needRole } from '../auth.js';
import { bad, notFound, idOf, text, logActivity, notify, notifyAdmins, wardOk, COMPLAINT_SQL, complaintView } from '../lib.js';
import { COMPLAINT_TYPES, COMPLAINT_STATUS, ref } from '../../shared/labels.js';

export default function complaintRoutes(db) {
  const r = express.Router();
  const load = (id) => db.get(`${COMPLAINT_SQL} WHERE p.id = ?`, idOf(id));

  r.get('/complaints', needRole('CITIZEN', 'ADMIN'), (req, res) => {
    const where = [];
    const args = [];
    if (req.user.role === 'CITIZEN') { where.push('p.citizen_id = ?'); args.push(req.user.id); }
    if (COMPLAINT_STATUS[req.query.status]) { where.push('p.status = ?'); args.push(req.query.status); }
    if (idOf(req.query.ward)) { where.push('p.ward_id = ?'); args.push(idOf(req.query.ward)); }
    const rows = db.all(`${COMPLAINT_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY CASE p.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END, p.id DESC LIMIT 300`, ...args);
    const counts = Object.fromEntries(Object.keys(COMPLAINT_STATUS).map((s) => [s, 0]));
    const own = req.user.role === 'CITIZEN';
    for (const c of db.all(`SELECT status, COUNT(*) AS n FROM complaints ${own ? 'WHERE citizen_id = ?' : ''} GROUP BY status`, ...(own ? [req.user.id] : []))) counts[c.status] = c.n;
    res.json({ complaints: rows.map(complaintView), counts });
  });

  r.post('/complaints', needRole('CITIZEN'), (req, res) => {
    const b = req.body || {};
    const location = text(b.location, 200);
    const description = text(b.description, 800);
    const errors = [];
    if (!COMPLAINT_TYPES[b.type]) errors.push('Choose what the complaint is about.');
    if (!wardOk(db, b.wardId)) errors.push('Choose the ward.');
    if (location.length < 5) errors.push('Enter where the problem is.');
    if (description.length < 10) errors.push('Describe the problem in at least 10 characters.');
    let requestId = null;
    if (b.requestId) {
      const q = db.get('SELECT id FROM requests WHERE id = ? AND citizen_id = ?', idOf(b.requestId), req.user.id);
      if (!q) errors.push('That pickup request is not one of yours.');
      else requestId = q.id;
    }
    if (errors.length) return bad(res, errors);
    const stamp = now();
    const out = db.run(`INSERT INTO complaints (citizen_id, type, ward_id, location, description, request_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, req.user.id, b.type, idOf(b.wardId), location, description, requestId, stamp, stamp);
    const id = Number(out.lastInsertRowid);
    notifyAdmins(db, 'New complaint', `${ref('COMP', id)} · ${COMPLAINT_TYPES[b.type]} · ${location}`, `/complaints/${id}`);
    logActivity(db, req.user.id, 'Complaint raised', ref('COMP', id));
    res.status(201).json({ complaint: complaintView(load(id)) });
  });

  r.get('/complaints/:id', needRole('CITIZEN', 'ADMIN'), (req, res) => {
    const p = load(req.params.id);
    if (!p || (req.user.role === 'CITIZEN' && p.citizen_id !== req.user.id)) return notFound(res);
    res.json({ complaint: complaintView(p) });
  });

  r.put('/complaints/:id', needRole('ADMIN'), (req, res) => {
    const p = load(req.params.id);
    if (!p) return notFound(res);
    const status = req.body?.status;
    const response = text(req.body?.response, 600);
    const errors = [];
    if (!COMPLAINT_STATUS[status]) errors.push('Choose a status.');
    if (['RESOLVED', 'REJECTED'].includes(status) && response.length < 5) errors.push('Write a short reply to the citizen before closing the complaint.');
    if (errors.length) return bad(res, errors);
    db.run('UPDATE complaints SET status = ?, response = ?, handled_by = ?, updated_at = ? WHERE id = ?', status, response, req.user.id, now(), p.id);
    notify(db, p.citizen_id, `Complaint ${COMPLAINT_STATUS[status].toLowerCase()}`, `${ref('COMP', p.id)}${response ? `: ${response}` : ''}`, `/complaints/${p.id}`);
    logActivity(db, req.user.id, 'Complaint updated', `${ref('COMP', p.id)} -> ${COMPLAINT_STATUS[status]}`);
    res.json({ complaint: complaintView(load(p.id)) });
  });

  return r;
}
