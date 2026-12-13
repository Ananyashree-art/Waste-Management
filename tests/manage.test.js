// WMS_TC_003 (segregation guide), WMS_TC_005 (recycling), WMS_TC_006 (complaints), WMS_TC_007 (reports), vehicles and people.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, as, ADMIN, COLLECTOR, CITIZEN, day } from './helpers.js';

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

test('TC03 items are classified into the right categories and listed under them', async () => {
  const items = [['Vegetable peel bag', 'WET'], ['Cardboard sheet', 'RECYCLABLE'], ['AA battery', 'HAZARDOUS'], ['PET bottle', 'RECYCLABLE']];
  for (const [name, category] of items) assert.equal((await collector.post('/guide', { name, category })).status, 201);
  const haz = await citizen.get('/guide?category=HAZARDOUS');
  assert.ok(haz.data.items.some((i) => i.name === 'AA battery'));
  assert.ok(haz.data.items.every((i) => i.category === 'HAZARDOUS'));
  const found = await citizen.get('/guide?q=battery');
  assert.ok(found.data.items.length >= 2);
});

test('TC03 an item without a category is refused, and citizens cannot edit the guide', async () => {
  const r = await admin.post('/guide', { name: 'Mystery item', category: '' });
  assert.equal(r.status, 400);
  assert.match(r.data.errors[0], /category/);
  assert.equal((await citizen.post('/guide', { name: 'X item', category: 'WET' })).status, 403);
  const dup = await admin.post('/guide', { name: 'plastic bottle', category: 'RECYCLABLE' });
  assert.match(dup.data.errors[0], /already/);
});

test('TC05 recycling quantity and status are updated step by step', async () => {
  const rec = s.db.get("SELECT id, kg FROM collections WHERE recycle_status = 'COLLECTED' LIMIT 1");
  const qty = await admin.put(`/recycling/${rec.id}`, { kg: 25 });
  assert.equal(qty.status, 200);
  assert.equal(qty.data.record.kg, 25);
  const sent = await admin.put(`/recycling/${rec.id}`, { status: 'SENT', recycler: 'Ward material recovery facility' });
  assert.equal(sent.data.record.status, 'SENT');
  const done = await collector.put(`/recycling/${rec.id}`, { status: 'RECYCLED' });
  assert.equal(done.data.record.status, 'RECYCLED');
  const back = await admin.put(`/recycling/${rec.id}`, { status: 'COLLECTED' });
  assert.equal(back.status, 400);
});

test('TC05 a negative quantity is rejected', async () => {
  const rec = s.db.get("SELECT id FROM collections WHERE recycle_status = 'COLLECTED' LIMIT 1");
  const r = await admin.put(`/recycling/${rec.id}`, { kg: -5 });
  assert.equal(r.status, 400);
  assert.match(r.data.errors[0], /above 0/);
  assert.equal((await citizen.get('/recycling')).status, 403);
});

test('TC06 a citizen registers a complaint, the admin replies, the citizen sees it', async () => {
  const r = await citizen.post('/complaints', { type: 'MISSED', wardId: 1, location: 'Near community dustbin, Salt Lake', description: 'Waste has not been collected for two days' });
  assert.equal(r.status, 201);
  assert.match(r.data.complaint.ref, /^COMP-\d{4}$/);
  const mine = await citizen.get('/complaints');
  assert.ok(mine.data.complaints.some((c) => c.id === r.data.complaint.id && c.status === 'OPEN'));
  const closeEmpty = await admin.put(`/complaints/${r.data.complaint.id}`, { status: 'RESOLVED', response: '' });
  assert.equal(closeEmpty.status, 400);
  const u = await admin.put(`/complaints/${r.data.complaint.id}`, { status: 'RESOLVED', response: 'Collected this morning. Sorry for the delay.' });
  assert.equal(u.status, 200);
  const seen = await citizen.get(`/complaints/${r.data.complaint.id}`);
  assert.equal(seen.data.complaint.status, 'RESOLVED');
  assert.match(seen.data.complaint.response, /Collected this morning/);
});

test('TC06 a complaint without description or location is refused', async () => {
  const r = await citizen.post('/complaints', { type: 'MISSED', wardId: 1, location: '', description: '' });
  assert.equal(r.status, 400);
  assert.equal(r.data.errors.length, 2);
  assert.equal((await collector.get('/complaints')).status, 403);
});

test('TC07 the admin dashboard and the collection summary report', async () => {
  const home = await admin.get('/home');
  assert.ok(home.data.stats.pending >= 1);
  const rep = await admin.get(`/reports?from=${day(-60)}&to=${day()}`);
  assert.equal(rep.status, 200);
  assert.equal(rep.data.empty, false);
  const kg = s.db.get('SELECT ROUND(SUM(kg),1) AS kg FROM collections').kg;
  assert.equal(rep.data.collectedKg, kg);
  assert.equal(rep.data.categories.length, 5);
  assert.equal(rep.data.recycling.length, 3);
});

test('TC07 a range with no records says no data, a reversed range is refused', async () => {
  const none = await admin.get('/reports?from=2020-01-01&to=2020-01-31');
  assert.equal(none.data.empty, true);
  const rev = await admin.get(`/reports?from=${day()}&to=${day(-5)}`);
  assert.equal(rev.status, 400);
});

test('vehicles: add, refuse a duplicate, send for repair', async () => {
  const r = await admin.post('/vehicles', { regNo: 'WB 26 N 5000', kind: 'TIPPER', capacityKg: 3000, wardId: 2 });
  assert.equal(r.status, 201);
  const dup = await admin.post('/vehicles', { regNo: 'wb 26 n 5000', kind: 'TIPPER', capacityKg: 3000 });
  assert.match(dup.data.errors.join(' '), /already registered/);
  const u = await admin.put(`/vehicles/${r.data.vehicle.id}`, { regNo: 'WB 26 N 5000', kind: 'TIPPER', capacityKg: 3000, wardId: 2, status: 'REPAIR' });
  assert.equal(u.data.vehicle.status, 'REPAIR');
});

test('people: the admin adds a collector and switches off another, whose pickups go back to the queue', async () => {
  const r = await admin.post('/people', { role: 'COLLECTOR', name: 'New Collector', email: 'new.collector@samplemc.example.org', phone: '9830099999', wardId: 2, password: 'start1234' });
  assert.equal(r.status, 201);
  const hasina = s.db.get("SELECT id FROM users WHERE email = 'hasina@samplemc.example.org'").id;
  const before = s.db.get("SELECT COUNT(*) AS n FROM requests WHERE collector_id = ? AND status = 'SCHEDULED'", hasina).n;
  const off = await admin.put(`/people/${hasina}`, { active: false });
  assert.equal(off.data.moved, before);
  const login = await fetch(`${s.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'hasina@samplemc.example.org', password: 'demo1234' }) });
  assert.equal(login.status, 403);
});
