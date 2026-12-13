// Pickup requests: citizens ask, the administrator schedules (date, slot, collector, vehicle),
// the collector marks the pickup done with weights per category, or says why it could not be done.
import express from 'express';
import { now, today, isDate } from '../db.js';
import { needLogin, needRole } from '../auth.js';
import {
  bad, notFound, idOf, text, slotText, logActivity, notify, notifyAdmins, wardOk, slotProblem, scheduleProblems, collectorLoad,
  REQUEST_SQL, requestView, logRequest,
} from '../lib.js';
import { CATEGORIES, SLOTS, SLOT_CODES, SLOT_CAPACITY, REQUEST_STATUS, VEHICLE_KINDS, ref } from '../../shared/labels.js';

export default function requestRoutes(db) {
  const r = express.Router();

  const load = (id) => db.get(`${REQUEST_SQL} WHERE r.id = ?`, idOf(id));
  // a citizen sees only their own requests, a collector only the ones given to them
  const canSee = (u, q) => u.role === 'ADMIN' || (u.role === 'CITIZEN' && q.citizen_id === u.id) || (u.role === 'COLLECTOR' && q.collector_id === u.id);

  r.get('/requests', needLogin, (req, res) => {
    const where = [];
    const args = [];
    if (req.user.role === 'CITIZEN') { where.push('r.citizen_id = ?'); args.push(req.user.id); }
    if (req.user.role === 'COLLECTOR') { where.push('r.collector_id = ?'); args.push(req.user.id); }
    const { status, ward, q, date } = req.query;
    if (REQUEST_STATUS[status]) { where.push('r.status = ?'); args.push(status); }
    if (idOf(ward)) { where.push('r.ward_id = ?'); args.push(idOf(ward)); }
    if (isDate(date)) { where.push('r.pickup_date = ?'); args.push(date); }
    if (q) {
      const like = `%${String(q).trim()}%`;
      const n = String(q).replace(/\D/g, '');
      where.push('(r.address LIKE ? OR c.name LIKE ? OR r.description LIKE ? OR r.id = ?)');
      args.push(like, like, like, n ? Number(n) : -1);
    }
    const sql = `${REQUEST_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY CASE r.status WHEN 'PENDING' THEN 0 WHEN 'SCHEDULED' THEN 1 ELSE 2 END,
               COALESCE(r.pickup_date, r.preferred_date, substr(r.created_at,1,10)), r.id DESC LIMIT 300`;
    const rows = db.all(sql, ...args).map(requestView);
    const counts = Object.fromEntries(Object.keys(REQUEST_STATUS).map((s) => [s, 0]));
    const countSql = `SELECT r.status, COUNT(*) AS n FROM requests r ${req.user.role === 'CITIZEN' ? 'WHERE r.citizen_id = ?' : req.user.role === 'COLLECTOR' ? 'WHERE r.collector_id = ?' : ''} GROUP BY r.status`;
    for (const c of db.all(countSql, ...(req.user.role === 'ADMIN' ? [] : [req.user.id]))) counts[c.status] = c.n;
    res.json({ requests: rows, counts });
  });

  r.post('/requests', needRole('CITIZEN'), (req, res) => {
    const b = req.body || {};
    const address = text(b.address, 200);
    const description = text(b.description, 600);
    const errors = [];
    if (!CATEGORIES[b.category]) errors.push('Choose the type of waste.');
    if (!wardOk(db, b.wardId)) errors.push('Choose the ward.');
    if (address.length < 5) errors.push('Enter the pickup address.');
    if (description.length < 5) errors.push('Describe the waste in a few words.');
    let kg = null;
    if (b.approxKg !== '' && b.approxKg != null) {
      kg = Number(b.approxKg);
      if (!Number.isFinite(kg) || kg <= 0 || kg > 2000) errors.push('Approximate weight must be between 0.1 and 2000 kg.');
    }
    let prefDate = null;
    let prefSlot = null;
    if (b.preferredDate) {
      // with no slot picked only the day is checked (start of today, so no slot counts as "started")
      const at = SLOTS[b.preferredSlot] ? new Date() : new Date(new Date().setHours(0, 0, 0, 0));
      const sp = slotProblem(b.preferredDate, SLOTS[b.preferredSlot] ? b.preferredSlot : 'S08', at);
      if (sp) errors.push(sp.replace('pickup date', 'preferred date'));
      else { prefDate = b.preferredDate; prefSlot = SLOTS[b.preferredSlot] ? b.preferredSlot : null; }
    }
    if (errors.length) return bad(res, errors);
    const stamp = now();
    const id = db.tx(() => {
      const out = db.run(`INSERT INTO requests (citizen_id, category, ward_id, address, landmark, description, approx_kg, preferred_date, preferred_slot, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, req.user.id, b.category, idOf(b.wardId), address, text(b.landmark, 120), description, kg, prefDate, prefSlot, stamp, stamp);
      const newId = Number(out.lastInsertRowid);
      logRequest(db, newId, 'PENDING', 'Request submitted', req.user.id);
      notifyAdmins(db, 'New pickup request', `${ref('WREQ', newId)} · ${CATEGORIES[b.category].label} · ${address}`, `/requests/${newId}`);
      logActivity(db, req.user.id, 'Pickup requested', ref('WREQ', newId));
      return newId;
    });
    res.status(201).json({ request: requestView(load(id)) });
  });

  r.get('/requests/:id', needLogin, (req, res) => {
    const q = load(req.params.id);
    if (!q || !canSee(req.user, q)) return notFound(res);
    const log = db.all(`SELECT l.*, u.name AS by_name FROM request_log l LEFT JOIN users u ON u.id = l.by_user
      WHERE l.request_id = ? ORDER BY l.id`, q.id).map((l) => ({ id: l.id, status: l.status, text: l.text, by: l.by_name, at: l.created_at }));
    const lines = db.all('SELECT * FROM collections WHERE request_id = ? ORDER BY id', q.id)
      .map((k) => ({ id: k.id, ref: ref('WREC', k.id), category: k.category, label: CATEGORIES[k.category]?.label, kg: k.kg, recycleStatus: k.recycle_status }));
    res.json({ request: requestView(q), log, lines });
  });

  // collectors (with their load in each slot of the chosen day) and vehicles, for the scheduling panel
  r.get('/requests/:id/options', needRole('ADMIN'), (req, res) => {
    const q = load(req.params.id);
    if (!q) return notFound(res);
    const date = isDate(req.query.date) ? req.query.date : (q.pickup_date || q.preferred_date || today());
    const collectors = db.all("SELECT id, name, ward_id FROM users WHERE role = 'COLLECTOR' AND is_active = 1 ORDER BY name").map((c) => {
      const load = collectorLoad(db, c.id, date, q.id);
      return { id: c.id, name: c.name, sameWard: c.ward_id === q.ward_id, load: Object.fromEntries(SLOT_CODES.map((s) => [s, load[s] || 0])) };
    }).sort((a, b) => Number(b.sameWard) - Number(a.sameWard));
    const vehicles = db.all("SELECT * FROM vehicles WHERE status = 'AVAILABLE' ORDER BY ward_id = ? DESC, reg_no", q.ward_id)
      .map((v) => ({ id: v.id, regNo: v.reg_no, kind: VEHICLE_KINDS[v.kind], capacityKg: v.capacity_kg }));
    res.json({ date, collectors, vehicles, capacity: SLOT_CAPACITY });
  });

  r.post('/requests/:id/schedule', needRole('ADMIN'), (req, res) => {
    const q = load(req.params.id);
    if (!q) return notFound(res);
    if (!['PENDING', 'SCHEDULED'].includes(q.status)) return bad(res, `This request is already ${REQUEST_STATUS[q.status].toLowerCase()}.`, 409);
    const b = req.body || {};
    const plan = { date: b.date, slot: b.slot, collectorId: idOf(b.collectorId), vehicleId: idOf(b.vehicleId) || null };
    const errors = scheduleProblems(db, plan, q.id);
    if (errors.length) return bad(res, errors);
    const re = q.status === 'SCHEDULED';
    db.tx(() => {
      db.run(`UPDATE requests SET status = 'SCHEDULED', pickup_date = ?, slot = ?, collector_id = ?, vehicle_id = ?, updated_at = ? WHERE id = ?`,
        plan.date, plan.slot, plan.collectorId, plan.vehicleId, now(), q.id);
      const c = db.get('SELECT name FROM users WHERE id = ?', plan.collectorId);
      const when = slotText(plan.date, plan.slot);
      logRequest(db, q.id, 'SCHEDULED', `${re ? 'Rescheduled' : 'Scheduled'} for ${when} with ${c.name}`, req.user.id);
      notify(db, q.citizen_id, re ? 'Pickup rescheduled' : 'Pickup scheduled', `${ref('WREQ', q.id)} will be collected on ${when}.`, `/requests/${q.id}`);
      notify(db, plan.collectorId, 'New pickup assigned', `${ref('WREQ', q.id)} · ${q.address} · ${when}`, `/requests/${q.id}`);
      if (re && q.collector_id && q.collector_id !== plan.collectorId) {
        notify(db, q.collector_id, 'Pickup moved to someone else', `${ref('WREQ', q.id)} is no longer on your list.`, '/requests');
      }
      logActivity(db, req.user.id, re ? 'Pickup rescheduled' : 'Pickup scheduled', `${ref('WREQ', q.id)} ${when}`);
    });
    res.json({ request: requestView(load(q.id)) });
  });

  r.post('/requests/:id/cancel', needRole('CITIZEN', 'ADMIN'), (req, res) => {
    const q = load(req.params.id);
    if (!q || !canSee(req.user, q)) return notFound(res);
    if (req.user.role === 'CITIZEN' && q.status !== 'PENDING') return bad(res, 'Only a request that is not yet scheduled can be cancelled. Please raise a complaint instead.', 409);
    if (!['PENDING', 'SCHEDULED'].includes(q.status)) return bad(res, `This request is already ${REQUEST_STATUS[q.status].toLowerCase()}.`, 409);
    const reason = text(req.body?.reason, 200) || (req.user.role === 'CITIZEN' ? 'Cancelled by the citizen' : '');
    if (!reason) return bad(res, 'Give a reason for cancelling.');
    db.tx(() => {
      db.run("UPDATE requests SET status = 'CANCELLED', note = ?, updated_at = ? WHERE id = ?", reason, now(), q.id);
      logRequest(db, q.id, 'CANCELLED', `Cancelled: ${reason}`, req.user.id);
      if (req.user.role === 'ADMIN') notify(db, q.citizen_id, 'Pickup request cancelled', `${ref('WREQ', q.id)}: ${reason}`, `/requests/${q.id}`);
      if (q.collector_id) notify(db, q.collector_id, 'Pickup cancelled', `${ref('WREQ', q.id)} is off your list.`, '/requests');
    });
    res.json({ request: requestView(load(q.id)) });
  });

  // collector: done, with what was weighed per category
  r.post('/requests/:id/collect', needRole('COLLECTOR'), (req, res) => {
    const q = load(req.params.id);
    if (!q || q.collector_id !== req.user.id) return notFound(res);
    if (q.status !== 'SCHEDULED') return bad(res, `This pickup is ${REQUEST_STATUS[q.status].toLowerCase()}, not scheduled.`, 409);
    if (q.pickup_date > today()) return bad(res, 'This pickup is not due yet.', 409);
    const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];
    const errors = [];
    const seen = new Set();
    const clean = [];
    for (const l of lines) {
      if (l == null || (l.kg === '' || l.kg == null)) continue;
      if (!CATEGORIES[l.category]) { errors.push('Every weight needs a waste category.'); continue; }
      const kg = Number(l.kg);
      if (!Number.isFinite(kg) || kg <= 0) { errors.push(`${CATEGORIES[l.category].label}: weight must be more than 0 kg.`); continue; }
      if (kg > 5000) { errors.push(`${CATEGORIES[l.category].label}: ${kg} kg looks too high.`); continue; }
      if (seen.has(l.category)) { errors.push(`${CATEGORIES[l.category].label} is listed twice.`); continue; }
      seen.add(l.category);
      clean.push({ category: l.category, kg: Math.round(kg * 10) / 10 });
    }
    if (!errors.length && !clean.length) errors.push('Enter the weight of at least one category.');
    if (errors.length) return bad(res, errors);
    const stamp = now();
    db.tx(() => {
      for (const l of clean) {
        db.run('INSERT INTO collections (request_id, category, kg, recycle_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          q.id, l.category, l.kg, CATEGORIES[l.category].recyclable ? 'COLLECTED' : null, stamp, stamp);
      }
      db.run("UPDATE requests SET status = 'COLLECTED', collected_at = ?, note = ?, updated_at = ? WHERE id = ?", stamp, text(req.body?.note, 200), stamp, q.id);
      const total = clean.reduce((s, l) => s + l.kg, 0);
      logRequest(db, q.id, 'COLLECTED', `Collected ${total.toFixed(1)} kg (${clean.map((l) => `${CATEGORIES[l.category].short} ${l.kg}`).join(', ')})`, req.user.id);
      notify(db, q.citizen_id, 'Waste collected', `${ref('WREQ', q.id)} was collected. Thank you for segregating!`, `/requests/${q.id}`);
      logActivity(db, req.user.id, 'Pickup collected', ref('WREQ', q.id));
    });
    res.json({ request: requestView(load(q.id)) });
  });

  // collector: could not collect, so it goes back to the administrator to schedule again
  r.post('/requests/:id/missed', needRole('COLLECTOR'), (req, res) => {
    const q = load(req.params.id);
    if (!q || q.collector_id !== req.user.id) return notFound(res);
    if (q.status !== 'SCHEDULED') return bad(res, 'Only a scheduled pickup can be reported.', 409);
    const reason = text(req.body?.reason, 200);
    if (reason.length < 3) return bad(res, 'Say why the pickup could not be done.');
    db.tx(() => {
      db.run("UPDATE requests SET status = 'PENDING', collector_id = NULL, vehicle_id = NULL, pickup_date = NULL, slot = NULL, note = ?, updated_at = ? WHERE id = ?", reason, now(), q.id);
      logRequest(db, q.id, 'PENDING', `Could not collect: ${reason}. Back in the queue.`, req.user.id);
      notifyAdmins(db, 'Pickup could not be done', `${ref('WREQ', q.id)}: ${reason}`, `/requests/${q.id}`);
      notify(db, q.citizen_id, 'Pickup delayed', `${ref('WREQ', q.id)} could not be collected (${reason}). It will be scheduled again.`, `/requests/${q.id}`);
    });
    res.json({ request: requestView(load(q.id)) });
  });

  return r;
}
