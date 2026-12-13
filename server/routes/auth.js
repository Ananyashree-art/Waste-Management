// Register (citizens), sign in / out, own profile, wards list and the notification bell.
import express from 'express';
import { now } from '../db.js';
import { hashPassword, checkPassword, publicUser, needLogin, passwordProblem } from '../auth.js';
import { bad, text, idOf, logActivity, notifyAdmins, wardOk } from '../lib.js';
import { MAX_LOGIN_TRIES, LOCK_MINUTES } from '../../shared/labels.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[6-9]\d{9}$/;

export default function authRoutes(db) {
  const r = express.Router();

  r.get('/health', (_req, res) => res.json({ ok: true }));
  r.get('/session', (req, res) => res.json({ user: publicUser(req.user) }));
  r.get('/wards', (_req, res) => res.json({ wards: db.all('SELECT id, name, area FROM wards ORDER BY id') }));

  // a new citizen account; staff accounts are made by the administrator
  r.post('/auth/register', (req, res) => {
    const b = req.body || {};
    const name = text(b.name, 80);
    const email = text(b.email, 120).toLowerCase();
    const phone = text(b.phone, 10);
    const address = text(b.address, 200);
    const errors = [];
    if (name.length < 2) errors.push('Enter your full name.');
    if (!EMAIL.test(email)) errors.push('Enter a valid email address.');
    if (!PHONE.test(phone)) errors.push('Enter a 10-digit mobile number.');
    if (!wardOk(db, b.wardId)) errors.push('Choose your ward.');
    if (address.length < 5) errors.push('Enter your house or street address.');
    const pp = passwordProblem(b.password || '');
    if (pp) errors.push(pp);
    else if (b.password !== b.confirm) errors.push('The two passwords do not match.');
    if (!errors.length && db.get('SELECT 1 FROM users WHERE email = ?', email)) errors.push('An account with this email already exists. Sign in instead.');
    if (errors.length) return bad(res, errors);
    const out = db.run(`INSERT INTO users (name, email, phone, address, ward_id, role, password_hash, created_at)
      VALUES (?, ?, ?, ?, ?, 'CITIZEN', ?, ?)`, name, email, phone, address, idOf(b.wardId), hashPassword(b.password), now());
    logActivity(db, out.lastInsertRowid, 'Registered', email);
    notifyAdmins(db, 'New citizen registered', `${name} (${email})`, '/people');
    res.status(201).json({ ok: true, message: 'Account created. You can sign in now.' });
  });

  r.post('/auth/login', (req, res) => {
    const email = text(req.body?.email, 120).toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) return bad(res, 'Enter your email and password.');
    const u = db.get('SELECT * FROM users WHERE email = ?', email);
    if (!u) return bad(res, 'The email or password is not right.', 401);
    if (!u.is_active) return bad(res, 'This account has been deactivated. Please contact the municipal office.', 403);
    const stamp = now();
    if (u.locked_until && u.locked_until > stamp) return bad(res, `Too many wrong passwords. Try again after ${u.locked_until.slice(11, 16)}.`, 423);
    if (!checkPassword(password, u.password_hash)) {
      const tries = (u.locked_until ? 0 : u.failed_tries) + 1;
      if (tries >= MAX_LOGIN_TRIES) {
        const until = now(new Date(Date.now() + LOCK_MINUTES * 60000));
        db.run('UPDATE users SET failed_tries = 0, locked_until = ? WHERE id = ?', until, u.id);
        logActivity(db, u.id, 'Sign-in locked', `${u.email} for ${LOCK_MINUTES} minutes`);
        return bad(res, `Wrong password ${MAX_LOGIN_TRIES} times. Sign-in is locked for ${LOCK_MINUTES} minutes.`, 423);
      }
      db.run('UPDATE users SET failed_tries = ?, locked_until = NULL WHERE id = ?', tries, u.id);
      return bad(res, 'The email or password is not right.', 401);
    }
    db.run('UPDATE users SET failed_tries = 0, locked_until = NULL WHERE id = ?', u.id);
    req.session.regenerate((err) => {
      if (err) return bad(res, 'Could not start your session.', 500);
      req.session.uid = u.id;
      logActivity(db, u.id, 'Signed in', u.email);
      res.json({ user: publicUser(u) });
    });
  });

  r.post('/auth/logout', (req, res) => {
    req.session.destroy(() => {
      res.clearCookie('wms.sid');
      res.json({ ok: true });
    });
  });

  r.put('/profile', needLogin, (req, res) => {
    const b = req.body || {};
    const phone = text(b.phone, 10);
    const address = text(b.address, 200);
    const errors = [];
    if (!PHONE.test(phone)) errors.push('Enter a 10-digit mobile number.');
    if (req.user.role === 'CITIZEN') {
      if (!wardOk(db, b.wardId)) errors.push('Choose your ward.');
      if (address.length < 5) errors.push('Enter your house or street address.');
    }
    if (errors.length) return bad(res, errors);
    db.run('UPDATE users SET phone = ?, address = ?, ward_id = COALESCE(?, ward_id) WHERE id = ?',
      phone, address, req.user.role === 'CITIZEN' ? idOf(b.wardId) : null, req.user.id);
    res.json({ user: publicUser(db.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
  });

  r.post('/auth/password', needLogin, (req, res) => {
    const { current = '', next = '' } = req.body || {};
    if (!checkPassword(current, req.user.password_hash)) return bad(res, 'Your current password is not right.');
    const p = passwordProblem(next);
    if (p) return bad(res, p);
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(next), req.user.id);
    logActivity(db, req.user.id, 'Password changed', req.user.email);
    res.json({ ok: true });
  });

  r.get('/notifications', needLogin, (req, res) => {
    const list = db.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', req.user.id);
    const unread = db.get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', req.user.id).n;
    res.json({ unread, notifications: list.map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, read: !!n.read_at, at: n.created_at })) });
  });

  r.post('/notifications/read', needLogin, (req, res) => {
    const id = idOf(req.body?.id);
    if (id) db.run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', now(), id, req.user.id);
    else db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), req.user.id);
    res.json({ ok: true });
  });

  return r;
}
