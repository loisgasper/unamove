import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useSocketEvent } from '../socket.js';
import { peso } from '../format.js';
import { FARE } from '../../shared/fare.js';
import TopBar from '../components/TopBar.jsx';
import InstallBanner from '../components/InstallBanner.jsx';
import NotifyBanner from '../components/NotifyBanner.jsx';
import OrderCard from '../components/OrderCard.jsx';

export default function CustomerHome() {
  const { user, token } = useAuth();
  const [orders, setOrders] = useState(null);

  useEffect(() => {
    api('/orders/mine', { token }).then((d) => setOrders(d.orders)).catch(() => setOrders([]));
  }, [token]);
  useSocketEvent('order:update', useCallback((o) => setOrders((list) => list?.map((x) => (x.id === o.id ? o : x))), []));

  return (
    <div className="page">
      <TopBar />
      <main className="content">
        <h2 className="greet">Hi, {user.name.split(' ')[0]}! 👋</h2>
        <p className="muted">What do you need bought today?</p>

        <Link to="/book" className="btn btn-big">
          + Book a Pasabuy
          <small>One or more stores, any items</small>
        </Link>

        <section>
          <h3 className="section-title">My orders</h3>
          {orders === null && <p className="muted">Loading…</p>}
          {orders?.length === 0 && <p className="card muted">No orders yet. Your bookings will show up here.</p>}
          <div className="stack">{orders?.map((o) => <OrderCard key={o.id} order={o} />)}</div>
        </section>

        <section className="card">
          <h3>How fares work</h3>
          <ul className="fare-list">
            <li><span>Base fare (first {FARE.freeKm} km to the store)</span><b>{peso(FARE.baseFare)}</b></li>
            <li><span>Every extra km</span><b>+{peso(FARE.perExtraKm)}</b></li>
            <li><span>Every additional store</span><b>+{peso(FARE.perExtraStore)}</b></li>
          </ul>
          <p className="muted small">Pay by Cash on Delivery or GCash.</p>
        </section>
      </main>
      <NotifyBanner />
      <InstallBanner />
    </div>
  );
}
