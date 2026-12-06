import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useSocketEvent } from '../socket.js';
import { peso, STATUS } from '../format.js';
import MapView from '../components/MapView.jsx';

export default function OrderDetail() {
  const { id } = useParams();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api(`/orders/${id}`, { token }).then((d) => setOrder(d.order)).catch((e) => setError(e.message));
  }, [id, token]);

  useSocketEvent('order:update', useCallback((o) => { if (o.id === +id) setOrder(o); }, [id]));
  useSocketEvent('orders:taken', useCallback((o) => {
    if (o.id === +id && user.role === 'rider') setError('Another rider took this order, or it was cancelled.');
  }, [id, user.role]));

  async function act(path) {
    setBusy(true);
    setError('');
    try {
      const d = await api(`/orders/${id}/${path}`, { method: 'POST', token });
      setOrder(d.order);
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
  const budget = order.stops.reduce((n, s) => n + (s.budget || 0), 0);
  const points = [
    { ...order.dropoff, kind: 'drop' },
    ...order.stops.map((s, i) => ({ lat: s.lat, lng: s.lng, kind: 'store', label: i + 1 })),
  ];

  return (
    <div className="page">
      <header className="subbar">
        <button className="icon-btn light" aria-label="Back" onClick={() => navigate('/')}>←</button>
        <strong>Order #{order.id}</strong>
      </header>
      <MapView points={points} height={230} />
      <main className="content">
        <div className={`status-banner ${st.tone}`}>
          {order.status === 'open' && <span className="spinner" />}
          {st.label}
        </div>

        {order.rider && (
          <section className="card person">
            <span className="avatar">🛵</span>
            <div><b>{isMyRide ? 'You' : order.rider.name}</b><small>Your rider</small></div>
            {!isMyRide && <a className="btn btn-sm" href={`tel:${order.rider.phone}`}>Call</a>}
          </section>
        )}
        {isMyRide && (
          <section className="card person">
            <span className="avatar">🙂</span>
            <div><b>{order.customer.name}</b><small>Customer</small></div>
            <a className="btn btn-sm" href={`tel:${order.customer.phone}`}>Call</a>
          </section>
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
        {(isCustomer || isMyRide) && !['open', 'cancelled'].includes(order.status) && (
          <p className="muted small center">Live tracking and chat are coming in the next update.</p>
        )}
      </main>
    </div>
  );
}
