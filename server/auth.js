import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { db, dataDir_ } from './db.js';

// Login-token secret: from JWT_SECRET, or a random one made on first run and kept in data/.
const secretFile = join(dataDir_, 'secret.key');
if (!process.env.JWT_SECRET && !existsSync(secretFile)) writeFileSync(secretFile, randomBytes(48).toString('hex'));
const SECRET = process.env.JWT_SECRET || readFileSync(secretFile, 'utf8');

// Max 5 wrong passwords per number per 15 minutes, and 30 login tries per device (IP) per 15 minutes.
const WINDOW = 15 * 60 * 1000;
const attempts = new Map();
function tooMany(key, max) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW);
  attempts.set(key, list);
  return list.length >= max;
}
const recordFail = (key) => attempts.set(key, [...(attempts.get(key) || []), Date.now()]);

const publicUser = (u) => ({ id: u.id, name: u.name, phone: u.phone, role: u.role });
const sign = (u) => jwt.sign({ id: u.id, role: u.role }, SECRET, { expiresIn: '30d' });

// Accepts 09XXXXXXXXX or +639XXXXXXXXX, stores as 09XXXXXXXXX
export function normalizePhone(raw = '') {
  const digits = String(raw).replace(/\D/g, '');
  if (/^639\d{9}$/.test(digits)) return '0' + digits.slice(2);
  if (/^09\d{9}$/.test(digits)) return digits;
  return null;
}

export const authRouter = Router();

authRouter.post('/register', (req, res) => {
  const { name, phone, password, role } = req.body || {};
  const cleanPhone = normalizePhone(phone);
  if (!name?.trim()) return res.status(400).json({ error: 'Please enter your name.' });
  if (!cleanPhone) return res.status(400).json({ error: 'Enter a valid PH mobile number (09XXXXXXXXX).' });
  if (!password || password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (!['customer', 'rider'].includes(role)) return res.status(400).json({ error: 'Choose customer or rider.' });

  if (db.prepare('SELECT 1 FROM users WHERE phone = ?').get(cleanPhone)) {
    return res.status(409).json({ error: 'That number is already registered. Try logging in.' });
  }
  const info = db
    .prepare('INSERT INTO users (name, phone, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name.trim(), cleanPhone, bcrypt.hashSync(password, 10), role);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.json({ token: sign(user), user: publicUser(user) });
});

authRouter.post('/login', (req, res) => {
  const { phone, password } = req.body || {};
  const ipKey = `ip:${req.ip}`;
  const phoneKey = `phone:${normalizePhone(phone)}`;
  if (tooMany(ipKey, 30) || tooMany(phoneKey, 5)) {
    return res.status(429).json({ error: 'Too many wrong tries. Please wait 15 minutes and try again.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(normalizePhone(phone));
  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    recordFail(ipKey);
    recordFail(phoneKey);
    return res.status(401).json({ error: 'Wrong number or password.' });
  }
  attempts.delete(phoneKey);
  res.json({ token: sign(user), user: publicUser(user) });
});

export function verifyToken(token) {
  try {
    const { id } = jwt.verify(token, SECRET);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return user ? publicUser(user) : null;
  } catch {
    return null;
  }
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only.' })));
}

export function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const user = verifyToken(token);
  if (!user) return res.status(401).json({ error: 'Please log in again.' });
  req.user = user;
  next();
}

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

// ---- Test accounts for local testing only. Turned off when NODE_ENV=production. ----
export const DEV_MODE = process.env.NODE_ENV !== 'production';
export const TEST_ACCOUNTS = [
  { name: 'Test Customer', phone: '09000000001', password: 'test1234', role: 'customer' },
  { name: 'Test Rider', phone: '09000000002', password: 'test1234', role: 'rider' },
  { name: 'Unamove Admin', phone: '09000000000', password: 'test1234', role: 'admin' },
];

export function seedTestAccounts() {
  if (!DEV_MODE) return;
  const insert = db.prepare('INSERT OR IGNORE INTO users (name, phone, password_hash, role) VALUES (?, ?, ?, ?)');
  for (const a of TEST_ACCOUNTS) insert.run(a.name, a.phone, bcrypt.hashSync(a.password, 10), a.role);
}

authRouter.post('/test-login', (req, res) => {
  if (!DEV_MODE) return res.status(404).json({ error: 'Not available.' });
  const acct = TEST_ACCOUNTS.find((a) => a.role === req.body?.role);
  const user = acct && db.prepare('SELECT * FROM users WHERE phone = ?').get(acct.phone);
  if (!user) return res.status(404).json({ error: 'Test account not found.' });
  res.json({ token: sign(user), user: publicUser(user) });
});

authRouter.get('/config', (_req, res) => res.json({ testLogin: DEV_MODE }));
