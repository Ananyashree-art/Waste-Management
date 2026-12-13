// WMS_TC_001: registration and login.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, CITIZEN } from './helpers.js';

let s;
before(async () => { s = await startServer(); });
after(() => s.stop());

const NEW = { name: 'Test User', email: 'citizen.test@example.com', phone: '9876512345', wardId: 1, address: 'AB-12, Sector I', password: 'Test@1234', confirm: 'Test@1234' };

test('TC01 a new citizen registers and then signs in', async () => {
  const c = client(s.base);
  const r = await c.post('/auth/register', NEW);
  assert.equal(r.status, 201);
  const l = await c.post('/auth/login', { email: NEW.email, password: NEW.password });
  assert.equal(l.status, 200);
  assert.equal(l.data.user.role, 'CITIZEN');
  const me = await c.get('/session');
  assert.equal(me.data.user.email, NEW.email);
  const home = await c.get('/home');
  assert.equal(home.status, 200);
});

test('TC01 the same email cannot register twice', async () => {
  const r = await client(s.base).post('/auth/register', { ...NEW, email: CITIZEN });
  assert.equal(r.status, 400);
  assert.match(r.data.errors.join(' '), /already exists/);
});

test('TC01 registration checks every field', async () => {
  const r = await client(s.base).post('/auth/register', { name: '', email: 'bad', phone: '12', wardId: 99, address: '', password: 'short', confirm: 'x' });
  assert.equal(r.status, 400);
  assert.ok(r.data.errors.length >= 5);
  const mismatch = await client(s.base).post('/auth/register', { ...NEW, email: 'other@example.com', confirm: 'Different1' });
  assert.match(mismatch.data.errors.join(' '), /do not match/);
});

test('TC01 a wrong password is refused and sign-in locks after 5 tries', async () => {
  const c = client(s.base);
  const r = await c.post('/auth/login', { email: CITIZEN, password: 'wrong1234' });
  assert.equal(r.status, 401);
  for (let i = 0; i < 3; i++) await c.post('/auth/login', { email: CITIZEN, password: 'wrong1234' });
  const locked = await c.post('/auth/login', { email: CITIZEN, password: 'wrong1234' });
  assert.equal(locked.status, 423);
  const right = await c.post('/auth/login', { email: CITIZEN, password: 'demo1234' });
  assert.equal(right.status, 423, 'still locked even with the right password');
  s.db.run('UPDATE users SET locked_until = NULL WHERE email = ?', CITIZEN);
});

test('pages need a signed-in user and the right role', async () => {
  const anon = client(s.base);
  assert.equal((await anon.get('/requests')).status, 401);
  const c = client(s.base);
  await c.login(CITIZEN);
  assert.equal((await c.get('/reports?from=2026-01-01&to=2026-01-31')).status, 403);
  assert.equal((await c.get('/vehicles')).status, 403);
});

test('a form post that is not JSON is refused', async () => {
  const r = await fetch(`${s.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'email=a&password=b' });
  assert.equal(r.status, 415);
});
