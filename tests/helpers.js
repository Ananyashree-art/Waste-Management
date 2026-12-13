// Test setup: a fresh temp database with the demo data and the API on a random free port for every test file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { seed } from '../server/seed.js';

export async function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-test-'));
  const db = openDb(path.join(dir, 'test.db'));
  seed(db);
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  return {
    db,
    base,
    async stop() {
      await new Promise((r) => server.close(r));
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

// a tiny browser: keeps the session cookie between calls
export function client(base) {
  let cookie = '';
  async function call(method, url, body) {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : await res.text();
    return { status: res.status, data };
  }
  return {
    get: (u) => call('GET', u),
    post: (u, b = {}) => call('POST', u, b),
    put: (u, b = {}) => call('PUT', u, b),
    async login(email, password = 'demo1234') {
      const r = await call('POST', '/auth/login', { email, password });
      if (r.status !== 200) throw new Error(`login failed for ${email}`);
      return r;
    },
  };
}

export const ADMIN = 'admin@samplemc.example.org';
export const COLLECTOR = 'collector@samplemc.example.org';
export const CITIZEN = 'citizen@example.com';

export async function as(s, email) {
  const c = client(s.base);
  await c.login(email);
  return c;
}

const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// local date n days from today
export function day(n = 0) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return fmt(d);
}
// the first Monday-Saturday on or after n days from today
export function workday(n = 1) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return fmt(d);
}
export function nextSunday() {
  const d = new Date();
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
  return fmt(d);
}
