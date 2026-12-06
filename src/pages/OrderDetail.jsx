import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useSocketEvent } from '../socket.js';
import { peso, STATUS } from '../format.js';
import MapView from '../components/MapView.jsx';
import NotifyBanner from '../components/NotifyBanner.jsx';

const ACTIVE = ['accepted', 'buying', 'on_the_way'];
const RIDER_NEXT = {
  accepted: { status: 'buying', label: "I'm at the store · start buying" },
  buying: { status: 'on_the_way', label: 'Got the items · heading to customer' },
  on_the_way: { status: 'delivered', label: 'Mark as delivered' },
};
const STEPS = ['accepted', 'buying', 'on_the_way', 'delivered'];
const STEP_LABEL = { accepted: 'Accepted', buying: 'Buying', on_the_way: 'On the way', delivered: 'Delivered' };

const secondsAgo = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z')) / 1000));
const directions = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;

export default function OrderDetail() {
  const { id } = useParams();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [rider, setRider] = useState(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const [eta, setEta] = useState(null);

  useEffect(() => {
    api(`/orders/${id}`, { token })
      .then((d) => {
        setOrder(d.order);
        if (d.order.riderLocation) setRider(d.order.riderLocation);
      })
      .catch((e) => setError(e.message));
    setUnread(+sessionStorage.getItem(`unamove.unread.${id}`) || 0);
  }, [id, token]);

  // refresh "last updated" text every 5 s
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);

  // Route + ETA, refreshed at most every 20 s while the rider moves
  const etaAt = useRef(0);
  useEffect(() => {
    if (!rider || !order || !ACTIVE.includes(order.status)) return setEta(null);
    if (Date.now() - etaAt.current < 20000 && eta?.status === order.status) return;
    etaAt.current = Date.now();
    api(`/orders/${id}/eta`, { token }).then((d) => d.eta && setEta({ ...d.eta, status: order.status })).catch(() => {});
  }, [rider?.lat, rider?.lng, order?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useSocketEvent('order:update', useCallback((o) => { if (o.id === +id) setOrder(o); }, [id]));
  useSocketEvent('rider:location', useCallback((l) => { if (l.orderId === +id) setRider(l); }, [id]));
  useSocketEvent('chat:message', useCallback((m) => {
    if (m.orderId === +id && m.senderId !== user.id) {
      setUnread((n) => {
        sessionStorage.setItem(`unamove.unread.${id}`, n + 1);
        return n + 1;
      });
    }
  }, [id, user.id]));
  useSocketEvent('orders:taken', useCallback((o) => {
    if (o.id === +id && user.role === 'rider') setError('Another rider took this order, or it was cancelled.');
  }, [id, user.role]));

  async function act(path, body) {
    setBusy(true);
    setError('');
    try {
      const d = await api(`/orders/${id}/${path}`, { method: 'POST', token, body });
      setOrder(d.order);
      window.dispatchEvent(new Event('unamove:refresh-orders'));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!order) {
    return (
      <div className="page">
        <header className="subbar"><button className="icon-btn light" onClick={() => navigate('/')}>←</button><strong>Order</strong></header>
        <main className="content">{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</main>
      </div>
    );
  }

  const st = STATUS[order.status];
  const isCustomer = order.customer.id === user.id;
  const isMyRide = order.rider?.id === user.id;
  const active = ACTIVE.includes(order.status);
  const budget = order.stops.reduce((n, s) => n + (s.budget || 0), 0);
  const points = [
    { ...order.dropoff, kind: 'drop' },
    ...order.stops.map((s, i) => ({ lat: s.lat, lng: s.lng, kind: 'store', label: i + 1 })),
  ];
  const next = isMyRide ? RIDER_NEXT[order.status] : null;
  const navTarget = order.status === 'on_the_way' ? order.dropoff : order.stops[0];
  const stepIdx = STEPS.indexOf(order.status);
  const canChat = (isCustomer || isMyRide) && order.rider && (active || order.status === 'delivered');

  function advance() {
    if (next.status === 'delivered') {
      const collect = order.paymentMethod === 'cod' ? `Collect ${peso(order.fare.total)} delivery fee plus the cost of the items. ` : '';
      if (!window.confirm(`${collect}Mark order #${order.id} as delivered?`)) return;
    }
    act('advance', { status: next.status });
  }

  return (
    <div className="page">
      <header className="subbar">
        <button className="icon-btn light" aria-label="Back" onClick={() => navigate('/')}>←</button>
        <strong>Order #{order.id}</strong>
      </header>
      <MapView points={points} rider={active && rider ? rider : null} riderLine={active ? eta?.line : null} height={active ? 300 : 220} />
      <main className="content">
        <div className={`status-banner ${st.tone}`}>
          {order.status === 'open' && <span className="spinner" />}
          <span className="grow">{st.label}</span>
          {active && eta && (
            <span className="eta"><b>~{eta.minutes} min</b><small>{order.status === 'on_the_way' ? `${eta.km} km away` : 'to deliver'}</small></span>
          )}
        </div>

        {stepIdx >= 0 && (
          <ol className="steps">
            {STEPS.map((s, i) => <li key={s} className={i <= stepIdx ? 'done' : ''}>{STEP_LABEL[s]}</li>)}
          </ol>
        )}

        {isCustomer && active && (
          <p className="muted small center">
            {rider
              ? <><span className="live-dot" /> Live · rider location updated {secondsAgo(rider.at) < 10 ? 'just now' : `${secondsAgo(rider.at)}s ago`}</>
              : 'Waiting for the rider’s location…'}
          </p>
        )}

        {(order.rider || isMyRide) && (
          <section className="card person">
            <span className="avatar">{isMyRide ? '🙂' : '🛵'}</span>
            <div>
              <b>{isMyRide ? order.customer.name : order.rider.name}</b>
              <small>{isMyRide ? 'Customer' : 'Your rider'}</small>
            </div>
            {canChat && (
              <Link className="btn btn-sm chat-btn" to={`/orders/${order.id}/chat`} onClick={() => sessionStorage.removeItem(`unamove.unread.${id}`)}>
                💬 Chat{unread > 0 && <span className="badge">{unread}</span>}
              </Link>
            )}
            {active && (
              <a className="btn btn-sm btn-ghost" href={`tel:${isMyRide ? order.customer.phone : order.rider.phone}`} aria-label="Call">📞</a>
            )}
          </section>
        )}

        {isMyRide && next && (
          <div className="rider-actions">
            <button className="btn btn-big" disabled={busy} onClick={advance}>{busy ? 'Saving…' : next.label}</button>
            <a className="btn btn-outline" href={directions(navTarget)} target="_blank" rel="noreferrer">
              🧭 Directions to {order.status === 'on_the_way' ? 'customer' : order.stops[0].name}
            </a>
          </div>
        )}

        {order.stops.map((s, i) => (
          <section className="card" key={i}>
            <h3><span className="num">{i + 1}</span> {s.name}</h3>
            <p className="muted small">{s.address}</p>
            <ul className="item-list">
              {s.items.map((it, k) => <li key={k}><b>{it.qty}×</b> {it.name}</li>)}
            </ul>
            {s.budget && <p className="muted small">Customer's estimate: {peso(s.budget)}</p>}
          </section>
        ))}

        <section className="card">
          <h3>📍 Deliver to</h3>
          <p>{order.dropoff.address}</p>
          {order.dropoff.notes && <p className="muted small">Note: {order.dropoff.notes}</p>}
        </section>

        <section className="card">
          <h3>Payment · {order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'GCash'}</h3>
          <ul className="fare-list compact">
            <li><span>Base fare</span><b>{peso(order.fare.baseFare)}</b></li>
            <li><span>Extra distance ({order.fare.extraKm} km)</span><b>{peso(order.fare.distanceCharge)}</b></li>
            <li><span>Extra stores ({order.fare.extraStores})</span><b>{peso(order.fare.storeCharge)}</b></li>
            <li className="total"><span>Delivery fee</span><b>{peso(order.fare.total)}</b></li>
            {budget > 0 && <li><span>Items (estimate)</span><b>~{peso(budget)}</b></li>}
            {user.role === 'rider' && (
              <li className="earn"><span>You earn (after ₱{order.fare.platformFee} Unamove fee)</span><b>{peso(order.fare.riderEarning)}</b></li>
            )}
          </ul>
          <p className="muted small">{order.fare.distanceKm} km from customer to store 1{order.distanceEstimated ? ' (approx.)' : ''}</p>
        </section>

        {error && <p className="error">{error}</p>}
        {user.role === 'rider' && order.status === 'open' && (
          <button className="btn btn-big" disabled={busy} onClick={() => act('accept')}>
            {busy ? 'Accepting…' : `Accept order · earn ${peso(order.fare.riderEarning)}`}
          </button>
        )}
        {isCustomer && order.status === 'open' && (
          <button className="btn btn-outline" disabled={busy} onClick={() => act('cancel')}>Cancel booking</button>
        )}
      </main>
      <NotifyBanner />
    </div>
  );
}
