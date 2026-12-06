import * as webpush from 'web-push';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Router } from 'express';
import { db, dataDir_ } from './db.js';
import { requireAuth } from './auth.js';

// VAPID keys identify our server to the phone's push service. Made once, kept in data/.
const keyFile = join(dataDir_, 'vapid.json');
if (!existsSync(keyFile)) writeFileSync(keyFile, JSON.stringify(webpush.generateVAPIDKeys()));
const vapid = JSON.parse(readFileSync(keyFile, 'utf8'));
webpush.setVapidDetails('mailto:admin@unamove.local', vapid.publicKey, vapid.privateKey);

export const pushRouter = Router();
pushRouter.get('/key', (_req, res) => res.json({ publicKey: vapid.publicKey }));
pushRouter.post('/subscribe', requireAuth, (req, res) => {
  const sub = req.body;
  if (!sub?.endpoint || !sub?.keys) return res.status(400).json({ error: 'Bad subscription.' });
  db.prepare(`INSERT INTO push_subscriptions (endpoint, user_id, keys) VALUES (?, ?, ?)
    ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, keys = excluded.keys`)
    .run(sub.endpoint, req.user.id, JSON.stringify(sub.keys));
  res.json({ ok: true });
});

/** Send a notification to every device a user has turned notifications on for. */
export function notifyUser(userId, payload) {
  const subs = db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId);
  for (const s of subs) {
    webpush
      .sendNotification({ endpoint: s.endpoint, keys: JSON.parse(s.keys) }, JSON.stringify(payload), { TTL: 600 })
      .catch((err) => {
        if (err.statusCode === 404 || err.statusCode === 410) {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(s.endpoint); // phone unsubscribed
        }
      });
  }
}

export function notifyRiders(payload, exceptUserId) {
  const riders = db.prepare(`SELECT DISTINCT p.user_id FROM push_subscriptions p JOIN users u ON u.id = p.user_id WHERE u.role = 'rider'`).all();
  for (const r of riders) if (r.user_id !== exceptUserId) notifyUser(r.user_id, payload);
}
