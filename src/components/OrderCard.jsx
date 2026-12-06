import { Link } from 'react-router-dom';
import { peso, STATUS, timeAgo } from '../format.js';

export default function OrderCard({ order, showEarning = false, action = null }) {
  const st = STATUS[order.status];
  const itemCount = order.stops.reduce((n, s) => n + s.items.reduce((m, it) => m + it.qty, 0), 0);
  return (
    <div className="order-card">
      <Link to={`/orders/${order.id}`} className="order-link">
        <div className="order-top">
          <span className={`status ${st.tone}`}>{st.label}</span>
          <span className="muted small">#{order.id} · {timeAgo(order.createdAt)}</span>
        </div>
        <p className="order-stores">
          {order.stops.map((s) => s.name).join(' → ')} → <span className="muted">{order.dropoff.address}</span>
        </p>
        <div className="order-meta">
          <span>{order.stops.length} store{order.stops.length > 1 ? 's' : ''} · {itemCount} item{itemCount > 1 ? 's' : ''} · {order.fare.distanceKm} km</span>
          <b>{showEarning ? `Earn ${peso(order.fare.riderEarning)}` : peso(order.fare.total)}</b>
        </div>
      </Link>
      {action}
    </div>
  );
}
