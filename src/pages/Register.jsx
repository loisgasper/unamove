import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function Register() {
  const { register } = useAuth();
  const [form, setForm] = useState({ name: '', phone: '', password: '', role: 'customer' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await register(form);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <img className="auth-logo small" src="/logo-full.png" alt="Unamove Courier Services" />
      <form className="card form" onSubmit={submit}>
        <h1>Create account</h1>
        <div className="role-pick" role="radiogroup" aria-label="I am a">
          {[
            ['customer', '🛍️', 'Customer', 'I want things bought & delivered'],
            ['rider', '🛵', 'Rider', 'I buy & deliver for customers'],
          ].map(([value, icon, title, sub]) => (
            <button type="button" key={value} role="radio" aria-checked={form.role === value}
              className={form.role === value ? 'selected' : ''} onClick={() => setForm({ ...form, role: value })}>
              <span className="role-icon">{icon}</span>
              <strong>{title}</strong>
              <small>{sub}</small>
            </button>
          ))}
        </div>
        <label>
          Full name
          <input autoComplete="name" value={form.name} onChange={set('name')} required />
        </label>
        <label>
          Mobile number
          <input type="tel" inputMode="numeric" autoComplete="tel" placeholder="09XX XXX XXXX"
            value={form.phone} onChange={set('phone')} required />
        </label>
        <label>
          Password
          <input type="password" autoComplete="new-password" minLength={6}
            value={form.password} onChange={set('password')} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <p className="muted center">Already have an account? <Link to="/login">Log in</Link></p>
      </form>
    </div>
  );
}
