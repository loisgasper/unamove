import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import InstallBanner from '../components/InstallBanner.jsx';

export default function Login() {
  const { login, testLogin } = useAuth();
  const [testMode, setTestMode] = useState(false);
  useEffect(() => { api('/auth/config').then((c) => setTestMode(c.testLogin)).catch(() => {}); }, []);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(phone, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <img className="auth-logo" src="/logo-full.png" alt="Unamove Courier Services" />
      <form className="card form" onSubmit={submit}>
        <h1>Welcome back</h1>
        <label>
          Mobile number
          <input type="tel" inputMode="numeric" autoComplete="tel" placeholder="09XX XXX XXXX"
            value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password"
            value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        {testMode && (
          <div className="test-login">
            <p className="small">Test mode: skip sign up</p>
            <div className="segmented">
              <button type="button" onClick={() => testLogin('customer').catch((e) => setError(e.message))}>🛍️ Test as customer</button>
              <button type="button" onClick={() => testLogin('rider').catch((e) => setError(e.message))}>🛵 Test as rider</button>
            </div>
            <button type="button" className="link-btn dark admin-test" onClick={() => testLogin('admin').catch((e) => setError(e.message))}>🔑 Test as admin</button>
          </div>
        )}
        <p className="muted center">New here? <Link to="/register">Create an account</Link></p>
      </form>
      <InstallBanner />
    </div>
  );
}
