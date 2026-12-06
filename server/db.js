import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
mkdirSync(dataDir, { recursive: true });

export const db = new Database(join(dataDir, 'unamove.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    phone         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('customer', 'rider')),
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id     INTEGER NOT NULL REFERENCES users(id),
    rider_id        INTEGER REFERENCES users(id),
    status          TEXT NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'accepted', 'buying', 'on_the_way', 'delivered', 'cancelled')),
    drop_lat        REAL NOT NULL,
    drop_lng        REAL NOT NULL,
    drop_address    TEXT NOT NULL,
    drop_notes      TEXT,
    distance_km     REAL NOT NULL,
    distance_estimated INTEGER NOT NULL DEFAULT 0,
    delivery_fee    INTEGER NOT NULL,
    platform_fee    INTEGER NOT NULL,
    rider_earning   INTEGER NOT NULL,
    fare_breakdown  TEXT NOT NULL,
    payment_method  TEXT NOT NULL CHECK (payment_method IN ('cod', 'gcash')),
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    accepted_at     TEXT
  );
  CREATE TABLE IF NOT EXISTS order_stops (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id  INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    seq       INTEGER NOT NULL,
    name      TEXT NOT NULL,
    address   TEXT NOT NULL,
    lat       REAL NOT NULL,
    lng       REAL NOT NULL,
    items     TEXT NOT NULL,      -- JSON: [{ name, qty }]
    budget    INTEGER              -- customer's estimated cost of goods, optional
  );
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
`);
