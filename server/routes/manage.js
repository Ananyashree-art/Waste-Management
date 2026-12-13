// Recycling records, the segregation guide, vehicles and people.
import express from 'express';
import { now } from '../db.js';
import { needLogin, needRole, hashPassword, passwordProblem } from '../auth.js';
import { bad, notFound, idOf, text, logActivity, wardOk, RECYCLE_SQL, recycleView } from '../lib.js';
import {
  CATEGORIES, RECYCLE_STATUS, RECYCLE_ORDER, RECYCLABLE_CODES, VEHICLE_KINDS, VEHICLE_STATUS, ROLES, SLOTS, ref,
} from '../../shared/labels.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[6-9]\d{9}$/;
const REG_NO = /^[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{1,4}$/;

export default function manageRoutes(db) {
  const r = express.Router();

  // ---------- recycling ----------
  r.get('/recycling', needRole('ADMIN', 'COLLECTOR'), (req, res) => {
    const where = ['k.recycle_status IS NOT NULL'];
    const args = [];
    if (RECYCLE_STATUS[req.query.status]) { where.push('k.recycle_status = ?'); args.push(req.query.status); }
    if (RECYCLABLE_CODES.includes(req.query.category)) { where.push('k.category = ?'); args.push(req.query.category); }
    const rows = db.all(`${RECYCLE_SQL} WHERE ${where.join(' AND ')} ORDER BY CASE k.recycle_status WHEN 'COLLECTED' THEN 0 WHEN 'SENT' THEN 1 ELSE 2 END, k.id DESC LIMIT 300`, ...args);
    const totals = Object.fromEntries(RECYCLE_ORDER.map((s) => [s, { count: 0, kg: 0 }]));
    for (const t of db.all('SELECT recycle_status AS s, COUNT(*) AS n, SUM(kg) AS kg FROM collections WHERE recycle_status IS NOT NULL GROUP BY recycle_status')) {
      totals[t.s] = { count: t.n, kg: Math.round(t.kg * 10) / 10 };
    }
    res.json({ records: rows.map(recycleView), totals });
  });

  // change the weight and/or move the record one or more steps forward (never back)
  r.put('/recycling/:id', needRole('ADMIN', 'COLLECTOR'), (req, res) => {
    const k = db.get(`${RECYCLE_SQL} WHERE k.id = ? AND k.recycle_status IS NOT NULL`, idOf(req.params.id));
    if (!k) return notFound(res);
    const b = req.body || {};
    const errors = [];
    let kg = k.kg;
    if (b.kg !== undefined && b.kg !== '') {
      kg = Number(b.kg);
      if (!Number.isFinite(kg) || kg <= 0) errors.push('Quantity must be a number above 0 kg.');
      else if (kg > 5000) errors.push('Quantity looks too high (over 5000 kg).');
      else if (k.recycle_status === 'RECYCLED' && kg !== k.kg) errors.push('A recycled record cannot change its quantity.');
    } else if (b.kg === '') errors.push('Enter the quantity in kg.');
    let status = k.recycle_status;
    if (b.status !== undefined) {
      if (!RECYCLE_STATUS[b.status]) errors.push('Choose a processing status.');
      else if (RECYCLE_ORDER.indexOf(b.status) < RECYCLE_ORDER.indexOf(k.recycle_status)) errors.push(`Status cannot go back from "${RECYCLE_STATUS[k.recycle_status]}".`);
      else status = b.status;
    }
    const recycler = b.recycler !== undefined ? text(b.recycler, 120) : k.recycler;
    if (status !== 'COLLECTED' && !recycler) errors.push('Enter the recycling unit the waste was sent to.');
    if (errors.length) return bad(res, errors);
    db.run('UPDATE collections SET kg = ?, recycle_status = ?, recycler = ?, updated_at = ? WHERE id = ?', Math.round(kg * 10) / 10, status, recycler, now(), k.id);
    logActivity(db, req.user.id, 'Recycling record updated', `${ref('WREC', k.id)} ${kg} kg ${RECYCLE_STATUS[status]}`);
    res.json({ record: recycleView(db.get(`${RECYCLE_SQL} WHERE k.id = ?`, k.id)) });
  });

  // ---------- segregation guide ----------
  r.get('/guide', needLogin, (req, res) => {
    const where = [];
    const args = [];
    if (CATEGORIES[req.query.category]) { where.push('category = ?'); args.push(req.query.category); }
    if (req.query.q) { where.push('(name LIKE ? OR tip LIKE ?)'); args.push(`%${req.query.q}%`, `%${req.query.q}%`); }
    const items = db.all(`SELECT * FROM waste_items ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY name COLLATE NOCASE`, ...args)
      .map((i) => ({ id: i.id, name: i.name, category: i.category, tip: i.tip }));
    res.json({ items });
  });

  function itemErrors(b, selfId = 0) {
    const name = text(b.name, 60);
    const errors = [];
    if (name.length < 2) errors.push('Enter the item name.');
    if (!CATEGORIES[b.category]) errors.push('Choose a category for this item.');
    if (name && db.get('SELECT 1 FROM waste_items WHERE name = ? AND id <> ?', name, selfId)) errors.push(`"${name}" is already in the guide.`);
    return { name, errors };
  }

  r.post('/guide', needRole('ADMIN', 'COLLECTOR'), (req, res) => {
    const { name, errors } = itemErrors(req.body || {});
    if (errors.length) return bad(res, errors);
    const out = db.run('INSERT INTO waste_items (name, category, tip, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)', name, req.body.category, text(req.body.tip, 200), req.user.id, now());
    logActivity(db, req.user.id, 'Guide item added', `${name} -> ${CATEGORIES[req.body.category].label}`);
    res.status(201).json({ item: { id: Number(out.lastInsertRowid), name, category: req.body.category, tip: text(req.body.tip, 200) } });
  });

  r.put('/guide/:id', needRole('ADMIN', 'COLLECTOR'), (req, res) => {
    const it = db.get('SELECT * FROM waste_items WHERE id = ?', idOf(req.params.id));
    if (!it) return notFound(res);
    const { name, errors } = itemErrors(req.body || {}, it.id);
    if (errors.length) return bad(res, errors);
    db.run('UPDATE waste_items SET name = ?, category = ?, tip = ?, updated_by = ?, updated_at = ? WHERE id = ?', name, req.body.category, text(req.body.tip, 200), req.user.id, now(), it.id);
    logActivity(db, req.user.id, 'Guide item changed', `${name} -> ${CATEGORIES[req.body.category].label}`);
    res.json({ item: { id: it.id, name, category: req.body.category, tip: text(req.body.tip, 200) } });
  });

  r.post('/guide/:id/delete', needRole('ADMIN'), (req, res) => {
    const it = db.get('SELECT * FROM waste_items WHERE id = ?', idOf(req.params.id));
    if (!it) return notFound(res);
    db.run('DELETE FROM waste_items WHERE id = ?', it.id);
    logActivity(db, req.user.id, 'Guide item removed', it.name);
    res.json({ ok: true });
  });

  // ---------- vehicles ----------
  const vehicleView = (v) => ({
    id: v.id, regNo: v.reg_no, kind: v.kind, kindLabel: VEHICLE_KINDS[v.kind], capacityKg: v.capacity_kg, wardId: v.ward_id, wardName: v.ward_name,
    status: v.status, statusLabel: VEHICLE_STATUS[v.status], notes: v.notes, tripsThisWeek: v.trips || 0,
  });
  const VEHICLE_SQL = `SELECT v.*, w.name AS ward_name,
      (SELECT COUNT(DISTINCT r.pickup_date || r.slot) FROM requests r WHERE r.vehicle_id = v.id AND r.pickup_date >= date('now','localtime','-6 days')) AS trips
    FROM vehicles v LEFT JOIN wards w ON w.id = v.ward_id`;

  r.get('/vehicles', needRole('ADMIN'), (_req, res) => {
    res.json({ vehicles: db.all(`${VEHICLE_SQL} ORDER BY CASE v.status WHEN 'AVAILABLE' THEN 0 WHEN 'REPAIR' THEN 1 ELSE 2 END, v.reg_no`).map(vehicleView) });
  });

  function vehicleErrors(b, selfId = 0) {
    const regNo = text(b.regNo, 16).toUpperCase().replace(/\s+/g, ' ');
    const errors = [];
    if (!REG_NO.test(regNo)) errors.push('Enter a registration number like WB 26 K 4471.');
    if (!VEHICLE_KINDS[b.kind]) errors.push('Choose the vehicle type.');
    const cap = Number(b.capacityKg);
    if (!Number.isInteger(cap) || cap < 50 || cap > 20000) errors.push('Capacity must be a whole number from 50 to 20000 kg.');
    if (b.wardId && !wardOk(db, b.wardId)) errors.push('Choose a valid ward.');
    if (b.status !== undefined && !VEHICLE_STATUS[b.status]) errors.push('Choose a status.');
    if (regNo && db.get('SELECT 1 FROM vehicles WHERE reg_no = ? AND id <> ?', regNo, selfId)) errors.push(`${regNo} is already registered.`);
    return { regNo, cap, errors };
  }

  r.post('/vehicles', needRole('ADMIN'), (req, res) => {
    const b = req.body || {};
    const { regNo, cap, errors } = vehicleErrors(b);
    if (errors.length) return bad(res, errors);
    const stamp = now();
    const out = db.run('INSERT INTO vehicles (reg_no, kind, capacity_kg, ward_id, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      regNo, b.kind, cap, idOf(b.wardId) || null, b.status || 'AVAILABLE', text(b.notes, 200), stamp, stamp);
    logActivity(db, req.user.id, 'Vehicle added', regNo);
    res.status(201).json({ vehicle: vehicleView(db.get(`${VEHICLE_SQL} WHERE v.id = ?`, out.lastInsertRowid)) });
  });

  r.put('/vehicles/:id', needRole('ADMIN'), (req, res) => {
    const v = db.get('SELECT * FROM vehicles WHERE id = ?', idOf(req.params.id));
    if (!v) return notFound(res);
    const b = { ...req.body };
    const { regNo, cap, errors } = vehicleErrors(b, v.id);
    if (errors.length) return bad(res, errors);
    const status = b.status || v.status;
    // a vehicle going off the road keeps its past trips, but is taken off pickups still to come
    let freed = 0;
    db.tx(() => {
      db.run('UPDATE vehicles SET reg_no = ?, kind = ?, capacity_kg = ?, ward_id = ?, status = ?, notes = ?, updated_at = ? WHERE id = ?',
        regNo, b.kind, cap, idOf(b.wardId) || null, status, text(b.notes, 200), now(), v.id);
      if (status !== 'AVAILABLE') {
        freed = Number(db.run("UPDATE requests SET vehicle_id = NULL WHERE vehicle_id = ? AND status = 'SCHEDULED'", v.id).changes);
      }
      logActivity(db, req.user.id, 'Vehicle updated', `${regNo} ${VEHICLE_STATUS[status]}`);
    });
    res.json({ vehicle: vehicleView(db.get(`${VEHICLE_SQL} WHERE v.id = ?`, v.id)), freed });
  });

  // ---------- people ----------
  const personView = (u) => ({
    id: u.id, name: u.name, email: u.email, phone: u.phone, address: u.address, wardId: u.ward_id, wardName: u.ward_name,
    role: u.role, roleLabel: ROLES[u.role], active: !!u.is_active, locked: !!(u.locked_until && u.locked_until > now()),
    requests: u.requests, createdAt: u.created_at,
  });
  const PEOPLE_SQL = `SELECT u.*, w.name AS ward_name,
      (SELECT COUNT(*) FROM requests r WHERE r.citizen_id = u.id OR r.collector_id = u.id) AS requests
    FROM users u LEFT JOIN wards w ON w.id = u.ward_id`;

  r.get('/people', needRole('ADMIN'), (req, res) => {
    const where = [];
    const args = [];
    if (ROLES[req.query.role]) { where.push('u.role = ?'); args.push(req.query.role); }
    if (req.query.q) { where.push('(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)'); args.push(...Array(3).fill(`%${req.query.q}%`)); }
    const rows = db.all(`${PEOPLE_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY u.is_active DESC, CASE u.role WHEN 'ADMIN' THEN 0 WHEN 'COLLECTOR' THEN 1 ELSE 2 END, u.name`, ...args);
    res.json({ people: rows.map(personView) });
  });

  // staff accounts (collectors and administrators) are made here
  r.post('/people', needRole('ADMIN'), (req, res) => {
    const b = req.body || {};
    const name = text(b.name, 80);
    const email = text(b.email, 120).toLowerCase();
    const phone = text(b.phone, 10);
    const errors = [];
    if (!['ADMIN', 'COLLECTOR'].includes(b.role)) errors.push('Choose the staff role.');
    if (name.length < 2) errors.push('Enter the full name.');
    if (!EMAIL.test(email)) errors.push('Enter a valid email address.');
    if (!PHONE.test(phone)) errors.push('Enter a 10-digit mobile number.');
    if (b.role === 'COLLECTOR' && !wardOk(db, b.wardId)) errors.push('Choose the ward this collector works in.');
    const pp = passwordProblem(b.password || '');
    if (pp) errors.push(pp);
    if (EMAIL.test(email) && db.get('SELECT 1 FROM users WHERE email = ?', email)) errors.push('An account with this email already exists.');
    if (errors.length) return bad(res, errors);
    const out = db.run('INSERT INTO users (name, email, phone, address, ward_id, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      name, email, phone, '', idOf(b.wardId) || null, b.role, hashPassword(b.password), now());
    logActivity(db, req.user.id, 'Staff account created', `${email} (${ROLES[b.role]})`);
    res.status(201).json({ person: personView(db.get(`${PEOPLE_SQL} WHERE u.id = ?`, out.lastInsertRowid)) });
  });

  // switch on/off, unlock, change a collector's ward
  r.put('/people/:id', needRole('ADMIN'), (req, res) => {
    const u = db.get('SELECT * FROM users WHERE id = ?', idOf(req.params.id));
    if (!u) return notFound(res);
    const b = req.body || {};
    if (b.active === false && u.id === req.user.id) return bad(res, 'You cannot deactivate your own account.');
    if (b.wardId !== undefined && !wardOk(db, b.wardId)) return bad(res, 'Choose a valid ward.');
    let moved = 0;
    db.tx(() => {
      if (typeof b.active === 'boolean') {
        db.run('UPDATE users SET is_active = ? WHERE id = ?', b.active ? 1 : 0, u.id);
        if (!b.active && u.role === 'COLLECTOR') {
          // their pickups still to come go back to the queue
          const rows = db.all("SELECT id FROM requests WHERE collector_id = ? AND status = 'SCHEDULED'", u.id);
          for (const q of rows) {
            db.run("UPDATE requests SET status = 'PENDING', collector_id = NULL, vehicle_id = NULL, pickup_date = NULL, slot = NULL, note = 'Collector unavailable', updated_at = ? WHERE id = ?", now(), q.id);
            db.run("INSERT INTO request_log (request_id, status, text, by_user, created_at) VALUES (?, 'PENDING', 'Collector deactivated; back in the queue', ?, ?)", q.id, req.user.id, now());
          }
          moved = rows.length;
        }
      }
      if (b.unlock) db.run('UPDATE users SET failed_tries = 0, locked_until = NULL WHERE id = ?', u.id);
      if (b.wardId !== undefined) db.run('UPDATE users SET ward_id = ? WHERE id = ?', idOf(b.wardId), u.id);
      logActivity(db, req.user.id, 'Account updated', u.email);
    });
    res.json({ person: personView(db.get(`${PEOPLE_SQL} WHERE u.id = ?`, u.id)), moved });
  });

  r.get('/activity', needRole('ADMIN'), (_req, res) => {
    const rows = db.all('SELECT a.*, u.name FROM activity a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 100');
    res.json({ activity: rows.map((a) => ({ id: a.id, who: a.name || 'System', action: a.action, detail: a.detail, at: a.created_at })) });
  });

  r.get('/slots', needLogin, (_req, res) => res.json({ slots: SLOTS }));

  return r;
}
