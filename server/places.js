import { Router } from 'express';
import { db } from './db.js';
import { requireAdmin, requireAuth } from './auth.js';
import { haversineKm } from '../shared/fare.js';

const round = (n) => Math.round(n * 10000) / 10000; // ~11 m, so the same store pinned twice matches

/**
 * Called when an order is placed. Stores already in our list get a "used" count.
 * A store the customer pinned themselves is NOT added to the shared list. It's kept as a
 * suggestion for the admin to review (approved = 0), and only that customer sees it in "Recent".
 */
export function rememberStores(userId, stops) {
  const findNear = db.prepare('SELECT * FROM stores WHERE name = ? COLLATE NOCASE');
  const bump = db.prepare(`UPDATE stores SET use_count = use_count + 1, last_used = datetime('now') WHERE id = ?`);
  const suggest = db.prepare(`INSERT INTO stores (name, address, lat, lng, use_count, approved) VALUES (?, ?, ?, ?, 1, 0) RETURNING id`);
  const use = db.prepare(`INSERT INTO store_uses (user_id, store_id) VALUES (?, ?) ON CONFLICT DO UPDATE SET used_at = datetime('now')`);
  for (const s of stops) {
    const p = { lat: +s.lat, lng: +s.lng };
    const match = findNear.all(s.name.trim()).find((st) => haversineKm(p, st) < 0.08); // same name within 80 m
    let id;
    if (match) {
      bump.run(match.id);
      id = match.id;
    } else {
      id = suggest.get(s.name.trim(), s.address || '', round(p.lat), round(p.lng)).id;
    }
    use.run(userId, id);
  }
}

const storeOut = (s) => ({ id: s.id, name: s.name, address: s.address, lat: s.lat, lng: s.lng, uses: s.use_count, approved: !!s.approved });

/** Our own approved stores matching a search, nearest first. */
export function searchOwnStores(q, center) {
  const rows = db.prepare(`SELECT * FROM stores WHERE approved = 1 AND name LIKE ? ESCAPE '\\' ORDER BY use_count DESC LIMIT 50`)
    .all(`%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`).map(storeOut);
  if (Number.isFinite(center?.lat)) rows.sort((a, b) => haversineKm(center, a) - haversineKm(center, b));
  return rows.slice(0, 6);
}

export const placesRouter = Router();

// Stores to suggest: this customer's recent ones, then popular approved ones near the map center.
placesRouter.get('/stores', requireAuth, (req, res) => {
  const center = { lat: +req.query.lat, lng: +req.query.lng };
  const recent = db.prepare(`
    SELECT s.* FROM store_uses u JOIN stores s ON s.id = u.store_id
    WHERE u.user_id = ? ORDER BY u.used_at DESC LIMIT 5`).all(req.user.id).map(storeOut);
  let popular = db.prepare('SELECT * FROM stores WHERE approved = 1 ORDER BY use_count DESC, last_used DESC LIMIT 300').all().map(storeOut);
  if (Number.isFinite(center.lat) && Number.isFinite(center.lng)) popular = popular.filter((s) => haversineKm(center, s) <= 15);
  res.json({ recent, popular: popular.slice(0, 40) });
});

// ---- Admin: manage the shared store list ----
placesRouter.get('/admin/stores', requireAdmin, (_req, res) => {
  res.json({ stores: db.prepare('SELECT * FROM stores ORDER BY approved ASC, use_count DESC, name').all().map(storeOut) });
});

placesRouter.post('/admin/stores', requireAdmin, (req, res) => {
  const { name, address, lat, lng } = req.body || {};
  if (!name?.trim() || !Number.isFinite(+lat) || !Number.isFinite(+lng)) return res.status(400).json({ error: 'Enter the store name and pin it.' });
  try {
    const row = db.prepare(`INSERT INTO stores (name, address, lat, lng, use_count, approved) VALUES (?, ?, ?, ?, 0, 1) RETURNING *`)
      .get(name.trim().slice(0, 100), String(address || '').slice(0, 200), round(+lat), round(+lng));
    res.json({ store: storeOut(row) });
  } catch {
    res.status(409).json({ error: 'That store is already in the list.' });
  }
});

placesRouter.put('/admin/stores/:id', requireAdmin, (req, res) => {
  const cur = db.prepare('SELECT * FROM stores WHERE id = ?').get(+req.params.id);
  if (!cur) return res.status(404).json({ error: 'Store not found.' });
  const b = req.body || {};
  const row = db.prepare('UPDATE stores SET name = ?, address = ?, lat = ?, lng = ?, approved = ? WHERE id = ? RETURNING *').get(
    String(b.name ?? cur.name).trim().slice(0, 100) || cur.name,
    String(b.address ?? cur.address).slice(0, 200),
    Number.isFinite(+b.lat) ? round(+b.lat) : cur.lat,
    Number.isFinite(+b.lng) ? round(+b.lng) : cur.lng,
    b.approved === undefined ? cur.approved : b.approved ? 1 : 0,
    cur.id);
  res.json({ store: storeOut(row) });
});

placesRouter.delete('/admin/stores/:id', requireAdmin, (req, res) => {
  db.transaction(() => {
    db.prepare('DELETE FROM store_uses WHERE store_id = ?').run(+req.params.id);
    db.prepare('DELETE FROM stores WHERE id = ?').run(+req.params.id);
  })();
  res.json({ ok: true });
});

// ---- Customers' saved addresses ----
placesRouter.get('/addresses', requireAuth, (req, res) => {
  res.json({ addresses: db.prepare('SELECT * FROM saved_addresses WHERE user_id = ? ORDER BY id').all(req.user.id) });
});

placesRouter.post('/addresses', requireAuth, (req, res) => {
  const { label, address, notes, lat, lng } = req.body || {};
  if (!label?.trim() || !Number.isFinite(+lat) || !Number.isFinite(+lng)) return res.status(400).json({ error: 'Missing address details.' });
  db.prepare(`INSERT INTO saved_addresses (user_id, label, address, notes, lat, lng) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, label) DO UPDATE SET address = excluded.address, notes = excluded.notes, lat = excluded.lat, lng = excluded.lng`)
    .run(req.user.id, label.trim().slice(0, 30), String(address || '').slice(0, 200), String(notes || '').slice(0, 300), +lat, +lng);
  res.json({ addresses: db.prepare('SELECT * FROM saved_addresses WHERE user_id = ? ORDER BY id').all(req.user.id) });
});

placesRouter.delete('/addresses/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM saved_addresses WHERE id = ? AND user_id = ?').run(+req.params.id, req.user.id);
  res.json({ ok: true });
});
