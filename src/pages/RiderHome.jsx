import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth.jsx';
import TopBar from '../components/TopBar.jsx';
import InstallBanner from '../components/InstallBanner.jsx';

// Going online turns on the phone's GPS. Live sharing to customers comes in step 3;
// for now this confirms the phone's location works over the secure link.
export default function RiderHome() {
  const { user } = useAuth();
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

        <section className="card">
          <h3>Open orders</h3>
          <p className="muted">No open orders yet. Customer bookings will show up here for you to pick.</p>
        </section>

        <section className="card">
          <h3>Today's earnings</h3>
          <p className="big-num">₱0</p>
          <p className="muted small">Unamove keeps a flat ₱5 per delivery. The rest is yours.</p>
        </section>
      </main>
      <InstallBanner />
    </div>
  );
}
