import { Router } from 'express';
import { db } from './db.js';
import { requireAuth } from './auth.js';
import { routeKm, routeVia } from './geo.js';
import { computeFare } from '../shared/fare.js';
import { rememberStores } from './places.js';
import { notifyRiders, notifyUser } from './push.js';

// Rider moves an order forward one step at a time.
const NEXT_STATUS = { accepted: 'buying', buying: 'on_the_way', on_the_way: 'delivered' };
const STATUS_PUSH = {
  accepted: (o) => ({ title: 'Rider found! 🛵', body: `${o.rider.name} accepted your order #${o.id}.` }),
  buying: () => ({ title: 'At the store 🛒', body: 'Your rider is buying your items now.' }),
  on_the_way: () => ({ title: 'On the way! 🛵', body: 'Your rider has your items and is heading to you.' }),
  delivered: (o) => ({ title: 'Delivered ✅', body: `Order #${o.id} is complete. Salamat sa Unamove!` }),
};
export function pushStatus(order) {
  const make = STATUS_PUSH[order.status];
  if (make) notifyUser(order.customer.id, { ...make(order), url: `/orders/${order.id}`, tag: `order-${order.id}` });
}

export const MAX_STORES = 5;

const isPoint = (p) => p && Number.isFinite(+p.lat) && Number.isFinite(+p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

function validate({ dropoff, stops, paymentMethod }, { forQuote = false } = {}) {
  if (!isPoint(dropoff)) return 'Set your delivery location.';
  if (!Array.isArray(stops) || stops.length === 0) return 'Add at least one store.';
  if (stops.length > MAX_STORES) return `You can add up to ${MAX_STORES} stores per booking.`;
  for (const [i, s] of stops.entries()) {
    if (!isPoint(s)) return `Set the location of store ${i + 1}.`;
    if (forQuote) continue;
    if (!s.name?.trim()) return `Enter the name of store ${i + 1}.`;
    const items = (s.items || []).filter((it) => it.name?.trim());
    if (items.length === 0) return `Add at least one item for ${s.name.trim()}.`;
  }
  if (!forQuote && !['cod', 'gcash'].includes(paymentMethod)) return 'Choose COD or GCash.';
  return null;
}

// The free 4 km is measured from the customer to the FIRST store.
async function quote(dropoff, stops) {
  const route = await routeKm(dropoff, stops[0]);
  return { fare: computeFare(route.km, stops.length), route: route.line, estimated: route.estimated };
}

export function loadOrder(id) {
  const o = db.prepare(`
    SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, r.name AS rider_name, r.phone AS rider_phone
    FROM orders o JOIN users c ON c.id = o.customer_id LEFT JOIN users r ON r.id = o.rider_id
    WHERE o.id = ?`).get(id);
  if (!o) return null;
  const stops = db.prepare('SELECT * FROM order_stops WHERE order_id = ? ORDER BY seq').all(id);
  return {
    id: o.id,
    status: o.status,
    createdAt: o.created_at,
    acceptedAt: o.accepted_at,
    customer: { id: o.customer_id, name: o.customer_name, phone: o.customer_phone },
    rider: o.rider_id ? { id: o.rider_id, name: o.rider_name, phone: o.rider_phone } : null,
    dropoff: { lat: o.drop_lat, lng: o.drop_lng, address: o.drop_address, notes: o.drop_notes },
    stops: stops.map((s) => ({ name: s.name, address: s.address, lat: s.lat, lng: s.lng, items: JSON.parse(s.items), budget: s.budget })),
    fare: JSON.parse(o.fare_breakdown),
    distanceEstimated: !!o.distance_estimated,
    paymentMethod: o.payment_method,
    riderLocation: o.rider_lat != null && ['accepted', 'buying', 'on_the_way'].includes(o.status)
      ? { lat: o.rider_lat, lng: o.rider_lng, heading: o.rider_heading, at: o.rider_loc_at }
      : null,
  };
}

// Open orders show riders the area and the items, but not the customer's phone.
const forOpenList = (o) => ({ ...o, customer: { name: o.customer.name.split(' ')[0] } });

export function ordersRouter(io) {
  const r = Router();
  r.use(requireAuth);

  r.post('/quote', async (req, res) => {
    const err = validate(req.body || {}, { forQuote: true });
    if (err) return res.status(400).json({ error: err });
    res.json(await quote(req.body.dropoff, req.body.stops));
  });

  r.post('/', async (req, res) => {
    if (req.user.role !== 'customer') return res.status(403).json({ error: 'Only customers can book.' });
    const body = req.body || {};
    const err = validate(body);
    if (err) return res.status(400).json({ error: err });

    const { fare, estimated } = await quote(body.dropoff, body.stops); // server price is the final price
    const id = db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO orders (customer_id, drop_lat, drop_lng, drop_address, drop_notes, distance_km, distance_estimated,
          delivery_fee, platform_fee, rider_earning, fare_breakdown, payment_method)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        req.user.id, +body.dropoff.lat, +body.dropoff.lng, String(body.dropoff.address || 'Pinned location').slice(0, 200),
        String(body.dropoff.notes || '').slice(0, 300), fare.distanceKm, estimated ? 1 : 0,
        fare.total, fare.platformFee, fare.riderEarning, JSON.stringify(fare), body.paymentMethod);
      const insertStop = db.prepare(`INSERT INTO order_stops (order_id, seq, name, address, lat, lng, items, budget)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
      body.stops.forEach((s, i) => {
        const items = s.items
          .filter((it) => it.name?.trim())
          .map((it) => ({ name: it.name.trim().slice(0, 120), qty: Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1)) }));
        const budget = parseInt(s.budget, 10);
        insertStop.run(info.lastInsertRowid, i, s.name.trim().slice(0, 100), String(s.address || '').slice(0, 200),
          +s.lat, +s.lng, JSON.stringify(items), budget > 0 ? budget : null);
      });
      return info.lastInsertRowid;
    })();

    rememberStores(req.user.id, body.stops);
    const order = loadOrder(id);
    io.to('riders').emit('orders:new', forOpenList(order));
    notifyRiders({
      title: `New order · earn ₱${order.fare.riderEarning}`,
      body: `${order.stops.map((s) => s.name).join(' → ')} · ${order.fare.distanceKm} km`,
      url: `/orders/${order.id}`,
      tag: `new-${order.id}`,
    });
    res.status(201).json({ order });
  });

  r.get('/mine', (req, res) => {
    const col = req.user.role === 'rider' ? 'rider_id' : 'customer_id';
    const ids = db.prepare(`SELECT id FROM orders WHERE ${col} = ? ORDER BY id DESC LIMIT 50`).all(req.user.id);
    res.json({ orders: ids.map(({ id }) => loadOrder(id)) });
  });

  r.get('/open', (req, res) => {
    if (req.user.role !== 'rider') return res.status(403).json({ error: 'Riders only.' });
    const ids = db.prepare(`SELECT id FROM orders WHERE status = 'open' ORDER BY id DESC LIMIT 50`).all();
    res.json({ orders: ids.map(({ id }) => forOpenList(loadOrder(id))) });
  });

  r.get('/:id', (req, res) => {
    const o = loadOrder(+req.params.id);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    const mine = o.customer.id === req.user.id || o.rider?.id === req.user.id;
    if (mine) return res.json({ order: o });
    if (req.user.role === 'rider' && o.status === 'open') return res.json({ order: forOpenList(o) });
    res.status(404).json({ error: 'Order not found.' });
  });

  // First rider to tap Accept gets it.
  r.post('/:id/accept', (req, res) => {
    if (req.user.role !== 'rider') return res.status(403).json({ error: 'Riders only.' });
    const busy = db.prepare(`SELECT id FROM orders WHERE rider_id = ? AND status IN ('accepted','buying','on_the_way')`).get(req.user.id);
    if (busy) return res.status(409).json({ error: `Finish order #${busy.id} first.` });
    const result = db.prepare(`UPDATE orders SET rider_id = ?, status = 'accepted', accepted_at = datetime('now')
      WHERE id = ? AND status = 'open'`).run(req.user.id, +req.params.id);
    if (result.changes === 0) return res.status(409).json({ error: 'Another rider already took this order.' });
    const order = loadOrder(+req.params.id);
    io.to(`user:${order.customer.id}`).emit('order:update', order);
    io.to('riders').emit('orders:taken', { id: order.id });
    pushStatus(order);
    res.json({ order });
  });

  r.post('/:id/advance', (req, res) => {
    const o = loadOrder(+req.params.id);
    if (!o || o.rider?.id !== req.user.id) return res.status(404).json({ error: 'Order not found.' });
    const next = NEXT_STATUS[o.status];
    if (!next || next !== req.body?.status) return res.status(409).json({ error: 'This order already moved on. Refresh the page.' });
    const stamp = next === 'on_the_way' ? ', picked_up_at = datetime(\'now\')' : next === 'delivered' ? ', delivered_at = datetime(\'now\')' : '';
    db.prepare(`UPDATE orders SET status = ?${stamp} WHERE id = ? AND status = ?`).run(next, o.id, o.status);
    const order = loadOrder(o.id);
    io.to(`user:${order.customer.id}`).to(`user:${req.user.id}`).emit('order:update', order);
    pushStatus(order);
    res.json({ order });
  });

  // Route + ETA from the rider's live position to what's next. Cached ~20 s per order.
  const etaCache = new Map();
  r.get('/:id/eta', async (req, res) => {
    const o = loadOrder(+req.params.id);
    if (!o || (o.customer.id !== req.user.id && o.rider?.id !== req.user.id)) return res.status(404).json({ error: 'Order not found.' });
    if (!o.riderLocation) return res.json({ eta: null });
    const hit = etaCache.get(o.id);
    if (hit && Date.now() - hit.at < 20000 && hit.status === o.status) return res.json({ eta: hit.eta });
    const via = o.status === 'on_the_way' ? [o.dropoff] : [...o.stops, o.dropoff];
    const route = await routeVia([o.riderLocation, ...via]);
    // add ~10 min shopping time per store not yet bought
    const shopping = o.status === 'accepted' ? o.stops.length * 10 : o.status === 'buying' ? 10 : 0;
    const eta = { minutes: Math.max(1, Math.round(route.minutes + shopping)), km: Math.round(route.km * 10) / 10, line: route.line, estimated: route.estimated };
    etaCache.set(o.id, { at: Date.now(), status: o.status, eta });
    res.json({ eta });
  });

  r.get('/:id/messages', (req, res) => {
    const o = loadOrder(+req.params.id);
    if (!o || (o.customer.id !== req.user.id && o.rider?.id !== req.user.id)) return res.status(404).json({ error: 'Order not found.' });
    res.json({ messages: db.prepare('SELECT id, sender_id AS senderId, body, created_at AS createdAt FROM messages WHERE order_id = ? ORDER BY id').all(o.id) });
  });

  r.post('/:id/cancel', (req, res) => {
    const result = db.prepare(`UPDATE orders SET status = 'cancelled' WHERE id = ? AND customer_id = ? AND status = 'open'`)
      .run(+req.params.id, req.user.id);
    if (result.changes === 0) return res.status(409).json({ error: 'This order can no longer be cancelled.' });
    io.to('riders').emit('orders:taken', { id: +req.params.id });
    res.json({ order: loadOrder(+req.params.id) });
  });

  return r;
}
