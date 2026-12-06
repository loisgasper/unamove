import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useSocketEvent } from '../socket.js';
import { peso } from '../format.js';
import OrderCard from '../components/OrderCard.jsx';
import TopBar from '../components/TopBar.jsx';
import InstallBanner from '../components/InstallBanner.jsx';
import NotifyBanner from '../components/NotifyBanner.jsx';

// Going online turns on the phone's GPS. Live sharing to customers comes in step 3;
// for now this confirms the phone's location works over the secure link.
export default function RiderHome() {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(null);
  const [mine, setMine] = useState([]);
  const [acceptError, setAcceptError] = useState('');

  useEffect(() => {
    api('/orders/open', { token }).then((d) => setOpen(d.orders)).catch(() => setOpen([]));
    api('/orders/mine', { token }).then((d) => setMine(d.orders)).catch(() => {});
  }, [token]);
  useSocketEvent('orders:new', useCallback((o) => setOpen((l) => [o, ...(l || []).filter((x) => x.id !== o.id)]), []));
  useSocketEvent('orders:taken', useCallback(({ id }) => setOpen((l) => l?.filter((x) => x.id !== id)), []));

  async function accept(id) {
    setAcceptError('');
    try {
      await api(`/orders/${id}/accept`, { method: 'POST', token });
      window.dispatchEvent(new Event('unamove:refresh-orders'));
      navigate(`/orders/${id}`);
    } catch (e) {
      setAcceptError(e.message);
      setOpen((l) => l?.filter((x) => x.id !== id || !/took/.test(e.message)));
    }
  }

  const active = mine.filter((o) => ['accepted', 'buying', 'on_the_way'].includes(o.status));
  const today = new Date().toISOString().slice(0, 10);
  const earnedToday = mine
    .filter((o) => o.status === 'delivered' && o.createdAt.startsWith(today))
    .reduce((n, o) => n + o.fare.riderEarning, 0);
  const [online, setOnline] = useState(false);
  const [pos, setPos] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const watchId = useRef(null);

  useEffect(() => () => stopWatch(), []);

  function stopWatch() {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }

  function toggle() {
    if (online) {
      stopWatch();
      setOnline(false);
      return;
    }
    setGpsError('');
    if (!window.isSecureContext) {
      setGpsError('Location needs a secure (https) link. Open the app through the tunnel link.');
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('This browser does not support location.');
      return;
    }
    watchId.current = navigator.geolocation.watchPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }),
      (err) => {
        setGpsError(err.code === 1 ? 'Location permission was denied. Allow it in your browser settings.' : err.message);
        stopWatch();
        setOnline(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    setOnline(true);
  }

  return (
    <div className="page">
      <TopBar />
      <main className="content">
        <h2 className="greet">Hi, {user.name.split(' ')[0]}! 🛵</h2>

        <button className={`online-toggle ${online ? 'on' : ''}`} onClick={toggle} aria-pressed={online}>
          <span className="dot" />
          {online ? 'You are ONLINE' : 'Go online'}
        </button>
        {gpsError && <p className="error">{gpsError}</p>}

        {online && (
          <section className="card">
            <h3>Your location</h3>
            {pos ? (
              <p className="mono">
                {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}<br />
                <span className="muted small">Accurate to about {pos.acc} m</span>
              </p>
            ) : (
              <p className="muted">Getting GPS…</p>
            )}
          </section>
        )}

        {active.length > 0 && (
          <section>
            <h3 className="section-title">Your current order</h3>
            <div className="stack">{active.map((o) => <OrderCard key={o.id} order={o} showEarning />)}</div>
          </section>
        )}

        <section>
          <h3 className="section-title">Open orders {open?.length ? <span className="count">{open.length}</span> : null}</h3>
          {acceptError && <p className="error">{acceptError}</p>}
          {open === null && <p className="muted">Loading…</p>}
          {open?.length === 0 && (
            <p className="card muted">No open orders right now. New bookings appear here instantly.</p>
          )}
          <div className="stack">
            {open?.map((o) => (
              <OrderCard key={o.id} order={o} showEarning
                action={<button className="btn accept-btn" onClick={() => accept(o.id)}>Accept · earn {peso(o.fare.riderEarning)}</button>} />
            ))}
          </div>
        </section>

        <section className="card">
          <h3>Today's earnings</h3>
          <p className="big-num">{peso(earnedToday)}</p>
          <p className="muted small">Unamove keeps a flat ₱5 per delivery. The rest is yours.</p>
        </section>
      </main>
      <NotifyBanner />
      <InstallBanner />
    </div>
  );
}
