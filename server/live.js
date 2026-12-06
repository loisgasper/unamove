import { db } from './db.js';
import { loadOrder } from './orders.js';
import { notifyUser } from './push.js';

const ACTIVE = ['accepted', 'buying', 'on_the_way'];

/** Real-time rider location and order chat over Socket.IO. */
export function attachLive(io) {
  io.on('connection', (socket) => {
    const { user } = socket.data;

    // Rider phone sends GPS every few seconds. It's only accepted (and only passed on)
    // while the rider has an active order, and only that order's customer receives it.
    socket.on('rider:location', (loc) => {
      if (user.role !== 'rider' || !Number.isFinite(+loc?.lat) || !Number.isFinite(+loc?.lng)) return;
      const order = db.prepare(`SELECT id, customer_id FROM orders WHERE rider_id = ? AND status IN ('accepted','buying','on_the_way')`).get(user.id);
      if (!order) return;
      const heading = Number.isFinite(+loc.heading) ? +loc.heading : null;
      db.prepare(`UPDATE orders SET rider_lat = ?, rider_lng = ?, rider_heading = ?, rider_loc_at = datetime('now') WHERE id = ?`)
        .run(+loc.lat, +loc.lng, heading, order.id);
      const payload = { orderId: order.id, lat: +loc.lat, lng: +loc.lng, heading, acc: +loc.acc || null, at: new Date().toISOString() };
      io.to(`user:${order.customer_id}`).to(`user:${user.id}`).emit('rider:location', payload);
    });

    socket.on('chat:send', ({ orderId, body } = {}, ack) => {
      const text = String(body || '').trim().slice(0, 1000);
      const o = loadOrder(+orderId);
      const isParty = o && (o.customer.id === user.id || o.rider?.id === user.id);
      if (!text || !isParty || !o.rider) return ack?.({ error: 'Chat is available once a rider accepts.' });
      if (!ACTIVE.includes(o.status) && o.status !== 'delivered') return ack?.({ error: 'This order is closed.' });
      const info = db.prepare('INSERT INTO messages (order_id, sender_id, body) VALUES (?, ?, ?)').run(o.id, user.id, text);
      const msg = { id: info.lastInsertRowid, orderId: o.id, senderId: user.id, body: text, createdAt: new Date().toISOString().slice(0, 19).replace('T', ' ') };
      const otherId = o.customer.id === user.id ? o.rider.id : o.customer.id;
      io.to(`user:${o.customer.id}`).to(`user:${o.rider.id}`).emit('chat:message', msg);
      notifyUser(otherId, { title: `💬 ${user.name.split(' ')[0]}`, body: text.slice(0, 120), url: `/orders/${o.id}/chat`, tag: `chat-${o.id}` });
      ack?.({ message: msg });
    });
  });
}
