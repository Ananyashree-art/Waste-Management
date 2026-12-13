// WMS_TC_002 (waste report) and WMS_TC_004 (collection request and pickup scheduling), plus the collector's side.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, as, ADMIN, COLLECTOR, CITIZEN, workday, day, nextSunday } from './helpers.js';

let s;
let citizen;
let admin;
let collector;
before(async () => {
  s = await startServer();
  citizen = await as(s, CITIZEN);
  admin = await as(s, ADMIN);
  collector = await as(s, COLLECTOR);
});
after(() => s.stop());

const collectorId = () => s.db.get('SELECT id FROM users WHERE email = ?', COLLECTOR).id;
const BODY = { category: 'DRY', wardId: 1, address: 'Salt Lake, Kolkata', description: 'Waste collected near the community bin', approxKg: 6 };

test('TC02 a citizen submits a request and gets a request number', async () => {
  const r = await citizen.post('/requests', BODY);
  assert.equal(r.status, 201);
  assert.match(r.data.request.ref, /^WREQ-\d{4}$/);
  assert.equal(r.data.request.status, 'PENDING');
  const one = await citizen.get(`/requests/${r.data.request.id}`);
  assert.equal(one.data.request.description, BODY.description);
  assert.equal(one.data.log[0].text, 'Request submitted');
});

test('TC02 a request without the required details is refused', async () => {
  const r = await citizen.post('/requests', { category: '', wardId: '', address: '', description: '' });
  assert.equal(r.status, 400);
  assert.equal(r.data.errors.length, 4);
  const neg = await citizen.post('/requests', { ...BODY, approxKg: -3 });
  assert.equal(neg.status, 400);
});

test('TC02 a citizen cannot open another citizen request', async () => {
  const other = s.db.get("SELECT r.id FROM requests r JOIN users u ON u.id = r.citizen_id WHERE u.email <> ? LIMIT 1", CITIZEN).id;
  assert.equal((await citizen.get(`/requests/${other}`)).status, 404);
});

test('TC04 the admin sees the new request and schedules it', async () => {
  const made = (await citizen.post('/requests', BODY)).data.request;
  const queue = await admin.get('/requests?status=PENDING');
  assert.ok(queue.data.requests.some((r) => r.id === made.id));
  const opts = await admin.get(`/requests/${made.id}/options?date=${workday(2)}`);
  assert.ok(opts.data.collectors.length >= 4);
  const r = await admin.post(`/requests/${made.id}/schedule`, { date: workday(2), slot: 'S10', collectorId: collectorId(), vehicleId: '' });
  assert.equal(r.status, 200);
  assert.equal(r.data.request.status, 'SCHEDULED');
  assert.equal(r.data.request.slotLabel, '10:00 am to 12:00 pm');
  const note = s.db.get("SELECT title FROM notifications WHERE user_id = (SELECT id FROM users WHERE email = ?) ORDER BY id DESC LIMIT 1", CITIZEN);
  assert.equal(note.title, 'Pickup scheduled');
});

test('TC04 an invalid or unavailable slot is refused', async () => {
  const made = (await citizen.post('/requests', BODY)).data.request;
  const past = await admin.post(`/requests/${made.id}/schedule`, { date: day(-1), slot: 'S10', collectorId: collectorId() });
  assert.match(past.data.errors.join(' '), /past/);
  const sunday = await admin.post(`/requests/${made.id}/schedule`, { date: nextSunday(), slot: 'S10', collectorId: collectorId() });
  assert.match(sunday.data.errors.join(' '), /Sundays/);
  const far = await admin.post(`/requests/${made.id}/schedule`, { date: day(40), slot: 'S10', collectorId: collectorId() });
  assert.match(far.data.errors.join(' '), /30 days/);
  const noSlot = await admin.post(`/requests/${made.id}/schedule`, { date: workday(3), slot: 'S99', collectorId: collectorId() });
  assert.match(noSlot.data.errors.join(' '), /slot/);
  // fill one slot to its limit of 4, then the 5th is refused
  const date = workday(5);
  for (let i = 0; i < 4; i++) {
    const q = (await citizen.post('/requests', BODY)).data.request;
    assert.equal((await admin.post(`/requests/${q.id}/schedule`, { date, slot: 'S14', collectorId: collectorId() })).status, 200);
  }
  const full = await admin.post(`/requests/${made.id}/schedule`, { date, slot: 'S14', collectorId: collectorId() });
  assert.equal(full.status, 400);
  assert.match(full.data.errors.join(' '), /limit 4/);
});

test('TC04 a vehicle under repair cannot be given a pickup', async () => {
  const made = (await citizen.post('/requests', BODY)).data.request;
  const repair = s.db.get("SELECT id FROM vehicles WHERE status = 'REPAIR'").id;
  const r = await admin.post(`/requests/${made.id}/schedule`, { date: workday(2), slot: 'S08', collectorId: collectorId(), vehicleId: repair });
  assert.match(r.data.errors.join(' '), /under repair/);
});

test('the collector marks a due pickup collected with weights per category', async () => {
  const due = s.db.get("SELECT id FROM requests WHERE collector_id = ? AND status = 'SCHEDULED' AND pickup_date <= ? LIMIT 1", collectorId(), day()).id;
  const bad = await collector.post(`/requests/${due}/collect`, { lines: [{ category: 'RECYCLABLE', kg: -2 }] });
  assert.equal(bad.status, 400);
  const empty = await collector.post(`/requests/${due}/collect`, { lines: [] });
  assert.equal(empty.status, 400);
  const r = await collector.post(`/requests/${due}/collect`, { lines: [{ category: 'RECYCLABLE', kg: 12.5 }, { category: 'WET', kg: 3 }] });
  assert.equal(r.status, 200);
  assert.equal(r.data.request.status, 'COLLECTED');
  const lines = s.db.all('SELECT category, recycle_status FROM collections WHERE request_id = ? ORDER BY category', due);
  assert.deepEqual(lines.map((l) => [l.category, l.recycle_status]), [['RECYCLABLE', 'COLLECTED'], ['WET', null]]);
});

test('a pickup not yet due cannot be marked collected; a missed one goes back to the queue', async () => {
  const later = s.db.get("SELECT id FROM requests WHERE collector_id = ? AND status = 'SCHEDULED' AND pickup_date > ? LIMIT 1", collectorId(), day()).id;
  const early = await collector.post(`/requests/${later}/collect`, { lines: [{ category: 'WET', kg: 2 }] });
  assert.equal(early.status, 409);
  const missed = await collector.post(`/requests/${later}/missed`, { reason: 'Gate locked, nobody at home' });
  assert.equal(missed.status, 200);
  assert.equal(missed.data.request.status, 'PENDING');
  assert.equal(missed.data.request.collectorId, null);
});

test('a collector cannot touch pickups given to someone else', async () => {
  const other = s.db.get("SELECT id FROM requests WHERE status = 'SCHEDULED' AND collector_id <> ? LIMIT 1", collectorId()).id;
  assert.equal((await collector.post(`/requests/${other}/collect`, { lines: [{ category: 'WET', kg: 2 }] })).status, 404);
});

test('a citizen can cancel only a pending request', async () => {
  const made = (await citizen.post('/requests', BODY)).data.request;
  const r = await citizen.post(`/requests/${made.id}/cancel`);
  assert.equal(r.data.request.status, 'CANCELLED');
  const sched = s.db.get("SELECT id FROM requests WHERE citizen_id = (SELECT id FROM users WHERE email = ?) AND status = 'SCHEDULED' LIMIT 1", CITIZEN).id;
  assert.equal((await citizen.post(`/requests/${sched}/cancel`)).status, 409);
});
