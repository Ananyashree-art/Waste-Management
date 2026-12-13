// Sign in, register (citizens), sign out and the profile page.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, formData, useApi } from '../api.js';
import { useSession } from '../session.jsx';
import { Errors, Notice, Field, Loading, PageHead, Avatar } from '../components/bits.jsx';
import { Logo } from '../components/Layout.jsx';
import { CATEGORIES, CORP, ROLES } from '../../shared/labels.js';

const DEMO = [
  ['Citizen', 'citizen@example.com'],
  ['Collector', 'collector@samplemc.example.org'],
  ['Admin', 'admin@samplemc.example.org'],
];

function AuthFrame({ children }) {
  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="auth-brand"><Logo /><span><b>WMS</b><small>{CORP}</small></span></div>
        <h1>Cleaner wards start at your doorstep.</h1>
        <p>Request a pickup, sort your waste into the right bin, and follow every request from submission to collection.</p>
        <ul className="bins" aria-label="The five bins">
          {Object.entries(CATEGORIES).map(([code, c]) => (
            <li key={code} className={`bin-${code}`}><span className="bin-lid" /><b>{c.short}</b><small>{c.bin}</small></li>
          ))}
        </ul>
      </section>
      <section className="auth-panel">{children}</section>
    </div>
  );
}

export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const { refresh } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const done = params.get('registered');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      await api.post('/auth/login', { email, password });
      await refresh();
      const next = params.get('next');
      navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : '/home', { replace: true });
    } catch (err) {
      setErrors(err.errors || [err.message]);
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h2>Sign in</h2>
        <p className="muted">Citizens, collectors and office staff use the same sign-in.</p>
        {done && <Notice tone="ok">Account created. Sign in with your email and password.</Notice>}
        <Errors list={errors} />
        <Field label="Email"><input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus required /></Field>
        <Field label="Password"><input name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="center">New here? <Link to="/register">Create a citizen account</Link></p>
        <div className="demo">
          <b>Demo accounts</b> <span className="muted">(password <code>demo1234</code>)</span>
          <div className="demo-list">
            {DEMO.map(([label, mail]) => (
              <button type="button" key={mail} className="chip" onClick={() => { setEmail(mail); setPassword('demo1234'); }}>{label}</button>
            ))}
          </div>
        </div>
      </form>
    </AuthFrame>
  );
}

export function Register() {
  const wards = useApi('/wards');
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      await api.post('/auth/register', formData(e.target));
      navigate('/?registered=1');
    } catch (err) {
      setErrors(err.errors || [err.message]);
      setBusy(false);
      window.scrollTo(0, 0);
    }
  }

  return (
    <AuthFrame>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h2>Create an account</h2>
        <p className="muted">For residents of the corporation. Staff accounts are made by the office.</p>
        <Errors list={errors} />
        <div className="grid2">
          <Field label="Full name" wide><input name="name" autoComplete="name" required /></Field>
          <Field label="Email"><input name="email" type="email" autoComplete="email" required /></Field>
          <Field label="Mobile number"><input name="phone" inputMode="numeric" maxLength={10} autoComplete="tel-national" placeholder="10 digits" required /></Field>
          <Field label="Ward">
            <select name="wardId" required defaultValue="">
              <option value="" disabled>Choose…</option>
              {wards.data?.wards.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.area}</option>)}
            </select>
          </Field>
          <Field label="Role"><input value="Citizen" readOnly className="readonly" /></Field>
          <Field label="House / street address" wide><input name="address" autoComplete="street-address" required /></Field>
          <Field label="Password" hint="At least 8 characters with a letter and a number."><input name="password" type="password" autoComplete="new-password" required /></Field>
          <Field label="Confirm password"><input name="confirm" type="password" autoComplete="new-password" required /></Field>
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <p className="center">Already registered? <Link to="/">Sign in</Link></p>
      </form>
    </AuthFrame>
  );
}

export function Logout() {
  const { refresh } = useSession();
  const navigate = useNavigate();
  useEffect(() => {
    api.post('/auth/logout').finally(async () => { await refresh(); navigate('/', { replace: true }); });
  }, [navigate, refresh]);
  return <Loading />;
}

export function Profile() {
  const { user, refresh } = useSession();
  const wards = useApi('/wards');
  const [msg, setMsg] = useState({});

  async function save(e) {
    e.preventDefault();
    try {
      await api.put('/profile', formData(e.target));
      await refresh();
      setMsg({ profile: ['ok', 'Details saved.'] });
    } catch (err) { setMsg({ profile: ['bad', err.errors.join(' ')] }); }
  }
  async function change(e) {
    e.preventDefault();
    const f = formData(e.target);
    if (f.next !== f.again) return setMsg({ pw: ['bad', 'The two new passwords do not match.'] });
    try {
      await api.post('/auth/password', f);
      e.target.reset();
      setMsg({ pw: ['ok', 'Password changed.'] });
    } catch (err) { setMsg({ pw: ['bad', err.errors.join(' ')] }); }
  }

  return (
    <>
      <PageHead title="My profile" eyebrow={ROLES[user.role]} />
      <div className="two-col">
        <form className="card" onSubmit={save}>
          <div className="row profile-top"><Avatar name={user.name} /><div><h2>{user.name}</h2><span className="muted">{user.email}</span></div></div>
          {msg.profile && <Notice tone={msg.profile[0]}>{msg.profile[1]}</Notice>}
          <Field label="Mobile number"><input name="phone" defaultValue={user.phone} maxLength={10} inputMode="numeric" /></Field>
          {user.role === 'CITIZEN' && (
            <>
              <Field label="Ward">
                <select name="wardId" defaultValue={user.wardId || ''}>
                  {wards.data?.wards.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.area}</option>)}
                </select>
              </Field>
              <Field label="Address"><input name="address" defaultValue={user.address} /></Field>
            </>
          )}
          <button className="btn btn-primary">Save details</button>
        </form>
        <form className="card" onSubmit={change}>
          <h2>Change password</h2>
          {msg.pw && <Notice tone={msg.pw[0]}>{msg.pw[1]}</Notice>}
          <Field label="Current password"><input name="current" type="password" autoComplete="current-password" /></Field>
          <Field label="New password" hint="At least 8 characters with a letter and a number."><input name="next" type="password" autoComplete="new-password" /></Field>
          <Field label="New password again"><input name="again" type="password" autoComplete="new-password" /></Field>
          <button className="btn btn-outline">Change password</button>
        </form>
      </div>
    </>
  );
}
