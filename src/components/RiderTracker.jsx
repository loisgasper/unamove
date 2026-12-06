import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { getSocket, useSocketEvent } from '../socket.js';

const ACTIVE = ['accepted', 'buying', 'on_the_way'];
const SEND_EVERY_MS = 4000;

/**
 * Runs in the background for riders. While the rider has an active order, it sends their
 * GPS to the server every few seconds and keeps the screen awake. Otherwise GPS is off.
 */
export default function RiderTracker() {
  const { token } = useAuth();
  const [activeId, setActiveId] = useState(null);
  const [state, setState] = useState('idle'); // idle | sharing | error
  const [err, setErr] = useState('');
  const lastSent = useRef(0);
  const pending = useRef(null);

  const refresh = useCallback(() => {
    api('/orders/mine', { token })
      .then((d) => setActiveId(d.orders.find((o) => ACTIVE.includes(o.status))?.id || null))
      .catch(() => {});
  }, [token]);
  useEffect(refresh, [refresh]);
  useSocketEvent('order:update', refresh);
  useEffect(() => {
    window.addEventListener('unamove:refresh-orders', refresh);
    return () => window.removeEventListener('unamove:refresh-orders', refresh);
  }, [refresh]);

  useEffect(() => {
    if (!activeId) {
      setState('idle');
      return;
    }
    if (!navigator.geolocation || !window.isSecureContext) {
      setState('error');
      setErr('Location needs the secure (https) link.');
      return;
    }
    const socket = getSocket(token);
    const send = (loc) => {
      lastSent.current = Date.now();
      socket.emit('rider:location', loc);
    };
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        setState('sharing');
        const loc = { lat: p.coords.latitude, lng: p.coords.longitude, heading: p.coords.heading, acc: p.coords.accuracy };
        if (Date.now() - lastSent.current >= SEND_EVERY_MS) send(loc);
        else pending.current = loc;
      },
      (e) => {
        setState('error');
        setErr(e.code === 1 ? 'Location is blocked. Allow it so the customer can track you.' : 'Looking for GPS signal…');
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 }
    );
    // flush the newest position if the rider stopped moving between sends
    const timer = setInterval(() => {
      if (pending.current && Date.now() - lastSent.current >= SEND_EVERY_MS) {
        send(pending.current);
        pending.current = null;
      }
    }, 1000);

    // Phones stop GPS when the screen turns off, so ask to keep it on while delivering.
    let wakeLock = null;
    const lock = () => navigator.wakeLock?.request('screen').then((l) => (wakeLock = l)).catch(() => {});
    const onVisible = () => document.visibilityState === 'visible' && lock();
    lock();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      wakeLock?.release().catch(() => {});
    };
  }, [activeId, token]);

  if (state === 'idle') return null;
  return (
    <div className={`tracker-pill ${state}`}>
      {state === 'sharing' ? <><span className="live-dot" /> Sharing your location with the customer</> : <>⚠️ {err}</>}
    </div>
  );
}
