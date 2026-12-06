import { Router } from 'express';
import { db } from './db.js';
import { requireAdmin } from './auth.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

adminRouter.get('/summary', (_req, res) => {
  const count = (sql) => db.prepare(sql).get().n;
  res.json({
    customers: count(`SELECT COUNT(*) n FROM users WHERE role = 'customer'`),
    riders: count(`SELECT COUNT(*) n FROM users WHERE role = 'rider'`),
    openOrders: count(`SELECT COUNT(*) n FROM orders WHERE status = 'open'`),
    activeOrders: count(`SELECT COUNT(*) n FROM orders WHERE status IN ('accepted','buying','on_the_way')`),
    delivered: count(`SELECT COUNT(*) n FROM orders WHERE status = 'delivered'`),
    unamoveEarnings: count(`SELECT COALESCE(SUM(platform_fee), 0) n FROM orders WHERE status = 'delivered'`),
    pendingStores: count(`SELECT COUNT(*) n FROM stores WHERE approved = 0`),
  });
});
