// SQLite through Node's built-in node:sqlite. Dates are kept as plain local 'YYYY-MM-DD' text.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_DB = path.join(ROOT, 'data', 'wms.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS wards (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  area TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  ward_id INTEGER REFERENCES wards(id),
  role TEXT NOT NULL DEFAULT 'CITIZEN' CHECK (role IN ('ADMIN','COLLECTOR','CITIZEN')),
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  failed_tries INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY,
  reg_no TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('COMPACTOR','TIPPER','ECART','TRICYCLE')),
  capacity_kg INTEGER NOT NULL CHECK (capacity_kg > 0),
  ward_id INTEGER REFERENCES wards(id),
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','REPAIR','RETIRED')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY,
  citizen_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL,
  ward_id INTEGER NOT NULL REFERENCES wards(id),
  address TEXT NOT NULL,
  landmark TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  approx_kg REAL,
  preferred_date TEXT,
  preferred_slot TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SCHEDULED','COLLECTED','CANCELLED')),
  pickup_date TEXT,
  slot TEXT,
  collector_id INTEGER REFERENCES users(id),
  vehicle_id INTEGER REFERENCES vehicles(id),
  note TEXT NOT NULL DEFAULT '',
  collected_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS request_log (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES requests(id),
  status TEXT NOT NULL,
  text TEXT NOT NULL,
  by_user INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
-- what was weighed at pickup; recyclable lines are the recycling records (WREC-xxxx)
CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES requests(id),
  category TEXT NOT NULL,
  kg REAL NOT NULL CHECK (kg > 0),
  recycle_status TEXT CHECK (recycle_status IN ('COLLECTED','SENT','RECYCLED')),
  recycler TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (request_id, category)
);
CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY,
  citizen_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  ward_id INTEGER NOT NULL REFERENCES wards(id),
  location TEXT NOT NULL,
  description TEXT NOT NULL,
  request_id INTEGER REFERENCES requests(id),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','REJECTED')),
  response TEXT NOT NULL DEFAULT '',
  handled_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS waste_items (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  category TEXT NOT NULL,
  tip TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
`;

export function openDb(file = process.env.WMS_DB || DEFAULT_DB) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return wrap(db);
}

// small helpers so route code reads like plain SQL
function wrap(db) {
  const cache = new Map();
  const prep = (sql) => {
    if (!cache.has(sql)) cache.set(sql, db.prepare(sql));
    return cache.get(sql);
  };
  let depth = 0;
  return {
    raw: db,
    all: (sql, ...p) => prep(sql).all(...p),
    get: (sql, ...p) => prep(sql).get(...p),
    run: (sql, ...p) => prep(sql).run(...p),
    exec: (sql) => db.exec(sql),
    // all-or-nothing block; a nested call just joins the outer one
    tx(fn) {
      if (depth > 0) return fn();
      db.exec('BEGIN IMMEDIATE');
      depth++;
      try {
        const out = fn();
        depth--;
        db.exec('COMMIT');
        return out;
      } catch (e) {
        depth--;
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: () => db.close(),
  };
}

// ---- dates: always the local calendar date, not UTC ----
const pad = (n) => String(n).padStart(2, '0');
export function today(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function now(d = new Date()) {
  return `${today(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  return today(new Date(y, m - 1, d + n));
}
export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}
export const weekday = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
