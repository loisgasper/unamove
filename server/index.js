import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { authRouter, verifyToken, seedTestAccounts, DEV_MODE } from './auth.js';
import { geoRouter } from './geo.js';
import { ordersRouter } from './orders.js';
import { placesRouter } from './places.js';
import { pushRouter } from './push.js';
import { attachLive } from './live.js';
import { adminRouter } from './admin.js';

const PORT = process.env.PORT || 3000;
const app = express();
app.set('trust proxy', 'loopback'); // real visitor IP through the Cloudflare tunnel
const httpServer = createServer(app);
const io = new Server(httpServer);

app.use(express.json({ limit: '100kb' }));
app.use('/api/auth', authRouter);
app.use('/api/geo', geoRouter);
app.use('/api/orders', ordersRouter(io));
app.use('/api/places', placesRouter);
app.use('/api/push', pushRouter);
app.use('/api/admin', adminRouter);
app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Real-time channel: every connection must carry a valid login token.
// Live rider location and chat (step 3) will run over this.
io.use((socket, next) => {
  const user = verifyToken(socket.handshake.auth?.token);
  if (!user) return next(new Error('unauthorized'));
  socket.data.user = user;
  next();
});
io.on('connection', (socket) => {
  const { user } = socket.data;
  socket.join(`user:${user.id}`);
  if (user.role === 'rider') socket.join('riders');
});
attachLive(io);

// Serve the built app (npm start). In dev, Vite serves it instead.
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(join(dist, 'index.html')));
}

seedTestAccounts();

httpServer.listen(PORT, () => {
  console.log(`\n  Unamove server running at http://localhost:${PORT}`);
  if (DEV_MODE) console.log('  Test mode: one-tap "Test as customer / rider" buttons are on the login screen.');
  if (existsSync(dist)) console.log('  For phone testing, run "npm run tunnel" in a second Terminal tab.\n');
});

export { io };
