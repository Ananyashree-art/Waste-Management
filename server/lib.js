// Shared rules used by several routes: replies, the activity log, notifications and the pickup slot checks.
import { now, today, addDays, isDate, weekday } from './db.js';
import {
  CATEGORIES, SLOTS, SLOT_CAPACITY, BOOK_AHEAD_DAYS, REQUEST_STATUS, COMPLAINT_TYPES, COMPLAINT_STATUS,
  RECYCLE_STATUS, ref,
} from '../shared/labels.js';

export const bad = (res, errors, code = 400) => res.status(code).json({ errors: Array.isArray(errors) ? errors : [errors] });
export const notFound = (res) => res.status(404).json({ errors: ['Not found.'] });
export const idOf = (v) => (/^\d+$/.test(String(v)) ? Number(v) : 0);
export const text = (v, max = 1000) => String(v ?? '').trim().slice(0, max);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// "Mon 14 Dec, 10:00 am to 12:00 pm"
export function slotText(ymd, slot) {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${DAYS[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]}, ${SLOTS[slot].label}`;
}

export function logActivity(db, userId, action, detail = '') {
  db.run('INSERT INTO activity (user_id, action, detail, created_at) VALUES (?, ?, ?, ?)', userId || null, action, detail, now());
}

export function notify(db, userId, title, body = '', link = '') {
  if (!userId) return;
  db.run('INSERT INTO notifications (user_id, title, body, link, created_at) VALUES (?, ?, ?, ?, ?)', userId, title, body, link, now());
}

export const adminIds = (db) => db.all("SELECT id FROM users WHERE role = 'ADMIN' AND is_active = 1").map((r) => r.id);
export const notifyAdmins = (db, title, body, link) => { for (const id of adminIds(db)) notify(db, id, title, body, link); };

export function wardOk(db, id) {
  return !!db.get('SELECT 1 FROM wards WHERE id = ?', idOf(id));
}

// ---- a pickup date and slot: Mon-Sat, today to 30 days ahead, and the slot must not have started yet ----
export function slotProblem(date, slot, at = new Date()) {
  if (!isDate(date)) return 'Choose a valid pickup date.';
  if (!SLOTS[slot]) return 'Choose a pickup time slot.';
  const day = today(at);
  if (date < day) return 'The pickup date is in the past.';
  if (date > addDays(day, BOOK_AHEAD_DAYS)) return `Pickups can be booked at most ${BOOK_AHEAD_DAYS} days ahead.`;
  if (weekday(date) === 0) return 'There is no collection on Sundays. Choose another day.';
  if (date === day) {
    const hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    if (hhmm >= SLOTS[slot].start) return 'That slot has already started today. Choose a later slot or another day.';
  }
  return null;
}

// how many pickups a collector already has in each slot of a day
export function collectorLoad(db, collectorId, date, exceptRequest = 0) {
  const rows = db.all(`SELECT slot, COUNT(*) AS n FROM requests
    WHERE collector_id = ? AND pickup_date = ? AND status = 'SCHEDULED' AND id <> ? GROUP BY slot`, collectorId, date, exceptRequest);
  return Object.fromEntries(rows.map((r) => [r.slot, r.n]));
}

// a vehicle can be with only one collector in one slot
export function vehicleBusy(db, vehicleId, collectorId, date, slot, exceptRequest = 0) {
  return db.get(`SELECT u.name FROM requests r JOIN users u ON u.id = r.collector_id
    WHERE r.vehicle_id = ? AND r.pickup_date = ? AND r.slot = ? AND r.status = 'SCHEDULED' AND r.collector_id <> ? AND r.id <> ? LIMIT 1`,
  vehicleId, date, slot, collectorId, exceptRequest);
}

export function scheduleProblems(db, { date, slot, collectorId, vehicleId }, requestId = 0) {
  const errors = [];
  const sp = slotProblem(date, slot);
  if (sp) errors.push(sp);
  const c = db.get("SELECT * FROM users WHERE id = ? AND role = 'COLLECTOR'", idOf(collectorId));
  if (!c) errors.push('Choose a waste collector.');
  else if (!c.is_active) errors.push(`${c.name} is no longer active.`);
  const v = vehicleId ? db.get('SELECT * FROM vehicles WHERE id = ?', idOf(vehicleId)) : null;
  if (vehicleId && !v) errors.push('That vehicle does not exist.');
  else if (v && v.status !== 'AVAILABLE') errors.push(`Vehicle ${v.reg_no} is ${v.status === 'REPAIR' ? 'under repair' : 'retired'}.`);
  if (errors.length) return errors;
  const used = collectorLoad(db, c.id, date, requestId)[slot] || 0;
  if (used >= SLOT_CAPACITY) errors.push(`${c.name} already has ${used} pickups in this slot (limit ${SLOT_CAPACITY}). Choose another slot or collector.`);
  if (v) {
    const busy = vehicleBusy(db, v.id, c.id, date, slot, requestId);
    if (busy) errors.push(`Vehicle ${v.reg_no} is already out with ${busy.name} in this slot.`);
  }
  return errors;
}

// ---- reading rows for the pages ----
export const REQUEST_SQL = `
  SELECT r.*, c.name AS citizen_name, c.phone AS citizen_phone, w.name AS ward_name,
         k.name AS collector_name, k.phone AS collector_phone, v.reg_no AS vehicle_no, v.kind AS vehicle_kind
  FROM requests r
  JOIN users c ON c.id = r.citizen_id
  JOIN wards w ON w.id = r.ward_id
  LEFT JOIN users k ON k.id = r.collector_id
  LEFT JOIN vehicles v ON v.id = r.vehicle_id`;

export function requestView(r) {
  return {
    id: r.id,
    ref: ref('WREQ', r.id),
    category: r.category,
    categoryLabel: CATEGORIES[r.category]?.label || r.category,
    wardId: r.ward_id,
    wardName: r.ward_name,
    address: r.address,
    landmark: r.landmark,
    description: r.description,
    approxKg: r.approx_kg,
    preferredDate: r.preferred_date,
    preferredSlot: r.preferred_slot,
    status: r.status,
    statusLabel: REQUEST_STATUS[r.status],
    pickupDate: r.pickup_date,
    slot: r.slot,
    slotLabel: r.slot ? SLOTS[r.slot]?.label : null,
    collectorId: r.collector_id,
    collectorName: r.collector_name,
    collectorPhone: r.collector_phone,
    vehicleId: r.vehicle_id,
    vehicleNo: r.vehicle_no,
    note: r.note,
    collectedAt: r.collected_at,
    citizenId: r.citizen_id,
    citizenName: r.citizen_name,
    citizenPhone: r.citizen_phone,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function logRequest(db, requestId, status, txt, userId) {
  db.run('INSERT INTO request_log (request_id, status, text, by_user, created_at) VALUES (?, ?, ?, ?, ?)', requestId, status, txt, userId || null, now());
}

export const COMPLAINT_SQL = `
  SELECT p.*, c.name AS citizen_name, c.phone AS citizen_phone, w.name AS ward_name, h.name AS handled_by_name
  FROM complaints p
  JOIN users c ON c.id = p.citizen_id
  JOIN wards w ON w.id = p.ward_id
  LEFT JOIN users h ON h.id = p.handled_by`;

export function complaintView(p) {
  return {
    id: p.id,
    ref: ref('COMP', p.id),
    type: p.type,
    typeLabel: COMPLAINT_TYPES[p.type] || p.type,
    wardId: p.ward_id,
    wardName: p.ward_name,
    location: p.location,
    description: p.description,
    requestId: p.request_id,
    requestRef: p.request_id ? ref('WREQ', p.request_id) : null,
    status: p.status,
    statusLabel: COMPLAINT_STATUS[p.status],
    response: p.response,
    handledBy: p.handled_by_name,
    citizenId: p.citizen_id,
    citizenName: p.citizen_name,
    citizenPhone: p.citizen_phone,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

export const RECYCLE_SQL = `
  SELECT k.*, r.ward_id, w.name AS ward_name, r.pickup_date, r.collector_id, u.name AS collector_name
  FROM collections k
  JOIN requests r ON r.id = k.request_id
  JOIN wards w ON w.id = r.ward_id
  LEFT JOIN users u ON u.id = r.collector_id`;

export function recycleView(k) {
  return {
    id: k.id,
    ref: ref('WREC', k.id),
    requestId: k.request_id,
    requestRef: ref('WREQ', k.request_id),
    category: k.category,
    categoryLabel: CATEGORIES[k.category]?.label || k.category,
    kg: k.kg,
    status: k.recycle_status,
    statusLabel: RECYCLE_STATUS[k.recycle_status],
    recycler: k.recycler,
    wardName: k.ward_name,
    pickupDate: k.pickup_date,
    collectorName: k.collector_name,
    updatedAt: k.updated_at,
  };
}
