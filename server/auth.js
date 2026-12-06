import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from './db.js';

// For local testing only. Set JWT_SECRET in the environment before going live.
const SECRET = process.env.JWT_SECRET || 'unamove-dev-secret-change-me';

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
  const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(normalizePhone(phone));
  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Wrong number or password.' });
  }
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
