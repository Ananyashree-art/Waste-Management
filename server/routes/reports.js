// The home page for each role, and the administrator's report for a date range.
import express from 'express';
import { today, addDays, isDate } from '../db.js';
import { needLogin, needRole } from '../auth.js';
import { bad, REQUEST_SQL, requestView, COMPLAINT_SQL, complaintView } from '../lib.js';
import { CATEGORY_CODES, CATEGORIES, RECYCLE_ORDER, RECYCLE_STATUS, REQUEST_STATUS, COMPLAINT_STATUS, COMPLAINT_TYPES } from '../../shared/labels.js';

const r1 = (n) => Math.round((n || 0) * 10) / 10;

export default function reportRoutes(db) {
  const r = express.Router();

  r.get('/home', needLogin, (req, res) => {
    const u = req.user;
    const day = today();
    if (u.role === 'CITIZEN') {
      const open = db.all(`${REQUEST_SQL} WHERE r.citizen_id = ? AND r.status IN ('PENDING','SCHEDULED') ORDER BY r.id DESC`, u.id).map(requestView);
      const recent = db.all(`${REQUEST_SQL} WHERE r.citizen_id = ? AND r.status IN ('COLLECTED','CANCELLED') ORDER BY r.updated_at DESC LIMIT 4`, u.id).map(requestView);
      const complaints = db.all(`${COMPLAINT_SQL} WHERE p.citizen_id = ? ORDER BY p.status IN ('RESOLVED','REJECTED'), p.id DESC LIMIT 4`, u.id).map(complaintView);
      const kg = db.get(`SELECT SUM(k.kg) AS kg, SUM(CASE WHEN k.recycle_status IS NOT NULL THEN k.kg END) AS rec FROM collections k JOIN requests r ON r.id = k.request_id WHERE r.citizen_id = ?`, u.id);
      const nextPickup = db.get(`SELECT pickup_date, slot FROM requests WHERE citizen_id = ? AND status = 'SCHEDULED' AND pickup_date >= ? ORDER BY pickup_date, slot LIMIT 1`, u.id, day);
      return res.json({ role: u.role, open, recent, complaints, totals: { kg: r1(kg.kg), recycledKg: r1(kg.rec) }, nextPickup });
    }
    if (u.role === 'COLLECTOR') {
      const todayList = db.all(`${REQUEST_SQL} WHERE r.collector_id = ? AND r.status = 'SCHEDULED' AND r.pickup_date <= ? ORDER BY r.pickup_date, r.slot, r.id`, u.id, day).map(requestView);
      const upcoming = db.all(`${REQUEST_SQL} WHERE r.collector_id = ? AND r.status = 'SCHEDULED' AND r.pickup_date > ? ORDER BY r.pickup_date, r.slot LIMIT 8`, u.id, day).map(requestView);
      const done = db.get(`SELECT COUNT(DISTINCT r.id) AS n, SUM(k.kg) AS kg FROM requests r JOIN collections k ON k.request_id = r.id
        WHERE r.collector_id = ? AND r.status = 'COLLECTED' AND substr(r.collected_at,1,10) >= ?`, u.id, addDays(day, -6));
      const doneToday = db.get(`SELECT COUNT(*) AS n FROM requests WHERE collector_id = ? AND status = 'COLLECTED' AND substr(collected_at,1,10) = ?`, u.id, day).n;
      return res.json({ role: u.role, today: todayList, upcoming, week: { pickups: done.n, kg: r1(done.kg) }, doneToday });
    }
    // administrator
    const count = (sql, ...a) => db.get(sql, ...a).n;
    const monthStart = `${day.slice(0, 8)}01`;
    const stats = {
      pending: count("SELECT COUNT(*) AS n FROM requests WHERE status = 'PENDING'"),
      today: count("SELECT COUNT(*) AS n FROM requests WHERE status = 'SCHEDULED' AND pickup_date = ?", day),
      overdue: count("SELECT COUNT(*) AS n FROM requests WHERE status = 'SCHEDULED' AND pickup_date < ?", day),
      openComplaints: count("SELECT COUNT(*) AS n FROM complaints WHERE status IN ('OPEN','IN_PROGRESS')"),
      monthKg: r1(db.get('SELECT SUM(k.kg) AS kg FROM collections k JOIN requests r ON r.id = k.request_id WHERE substr(r.collected_at,1,10) >= ?', monthStart).kg),
      vehiclesFree: count("SELECT COUNT(*) AS n FROM vehicles WHERE status = 'AVAILABLE'"),
      vehiclesRepair: count("SELECT COUNT(*) AS n FROM vehicles WHERE status = 'REPAIR'"),
      toRecycle: count("SELECT COUNT(*) AS n FROM collections WHERE recycle_status = 'COLLECTED'"),
    };
    const queue = db.all(`${REQUEST_SQL} WHERE r.status = 'PENDING' ORDER BY COALESCE(r.preferred_date, '9999'), r.id LIMIT 6`).map(requestView);
    const complaints = db.all(`${COMPLAINT_SQL} WHERE p.status IN ('OPEN','IN_PROGRESS') ORDER BY p.id DESC LIMIT 5`).map(complaintView);
    const byCategory = CATEGORY_CODES.map((c) => ({
      category: c, label: CATEGORIES[c].label,
      kg: r1(db.get('SELECT SUM(k.kg) AS kg FROM collections k JOIN requests r ON r.id = k.request_id WHERE k.category = ? AND substr(r.collected_at,1,10) >= ?', c, monthStart).kg),
    }));
    // last 7 days of collected weight
    const days = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((d) => ({
      date: d, kg: r1(db.get('SELECT SUM(k.kg) AS kg FROM collections k JOIN requests r ON r.id = k.request_id WHERE substr(r.collected_at,1,10) = ?', d).kg),
    }));
    res.json({ role: u.role, stats, queue, complaints, byCategory, days });
  });

  // a summary of requests, collected weight, recycling and complaints between two dates
  r.get('/reports', needRole('ADMIN'), (req, res) => {
    const from = req.query.from;
    const to = req.query.to;
    const errors = [];
    if (!isDate(from) || !isDate(to)) errors.push('Choose both a start date and an end date.');
    else if (from > to) errors.push('The start date is after the end date.');
    if (errors.length) return bad(res, errors);
    const inRange = (col) => `substr(${col},1,10) BETWEEN ? AND ?`;

    const requests = Object.fromEntries(Object.keys(REQUEST_STATUS).map((s) => [s, 0]));
    for (const x of db.all(`SELECT status, COUNT(*) AS n FROM requests WHERE ${inRange('created_at')} GROUP BY status`, from, to)) requests[x.status] = x.n;
    const requestTotal = Object.values(requests).reduce((a, b) => a + b, 0);

    const categories = CATEGORY_CODES.map((c) => {
      const row = db.get(`SELECT COUNT(*) AS n, SUM(k.kg) AS kg FROM collections k JOIN requests r ON r.id = k.request_id
        WHERE k.category = ? AND ${inRange('r.collected_at')}`, c, from, to);
      const asked = db.get(`SELECT COUNT(*) AS n FROM requests WHERE category = ? AND ${inRange('created_at')}`, c, from, to).n;
      return { category: c, label: CATEGORIES[c].label, requests: asked, pickups: row.n, kg: r1(row.kg) };
    });
    const collectedKg = r1(categories.reduce((s, c) => s + c.kg, 0));

    const recycling = RECYCLE_ORDER.map((s) => {
      const row = db.get(`SELECT COUNT(*) AS n, SUM(k.kg) AS kg FROM collections k JOIN requests r ON r.id = k.request_id
        WHERE k.recycle_status = ? AND ${inRange('r.collected_at')}`, s, from, to);
      return { status: s, label: RECYCLE_STATUS[s], records: row.n, kg: r1(row.kg) };
    });

    const wards = db.all(`SELECT w.name,
        (SELECT COUNT(*) FROM requests r WHERE r.ward_id = w.id AND ${inRange('r.created_at')}) AS requests,
        (SELECT COUNT(*) FROM requests r WHERE r.ward_id = w.id AND r.status = 'COLLECTED' AND ${inRange('r.collected_at')}) AS collected,
        (SELECT SUM(k.kg) FROM collections k JOIN requests r ON r.id = k.request_id WHERE r.ward_id = w.id AND ${inRange('r.collected_at')}) AS kg,
        (SELECT COUNT(*) FROM complaints p WHERE p.ward_id = w.id AND ${inRange('p.created_at')}) AS complaints
      FROM wards w ORDER BY w.id`, from, to, from, to, from, to, from, to).map((w) => ({ ...w, kg: r1(w.kg) }));

    const complaints = Object.fromEntries(Object.keys(COMPLAINT_STATUS).map((s) => [s, 0]));
    for (const x of db.all(`SELECT status, COUNT(*) AS n FROM complaints WHERE ${inRange('created_at')} GROUP BY status`, from, to)) complaints[x.status] = x.n;
    const complaintTypes = db.all(`SELECT type, COUNT(*) AS n FROM complaints WHERE ${inRange('created_at')} GROUP BY type ORDER BY n DESC`, from, to)
      .map((x) => ({ type: x.type, label: COMPLAINT_TYPES[x.type], count: x.n }));
    const complaintTotal = Object.values(complaints).reduce((a, b) => a + b, 0);

    const empty = requestTotal === 0 && collectedKg === 0 && complaintTotal === 0;
    res.json({ from, to, empty, requests, requestTotal, categories, collectedKg, recycling, wards, complaints, complaintTypes, complaintTotal });
  });

  return r;
}
