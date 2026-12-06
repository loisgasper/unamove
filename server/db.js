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

// Step 3: our own store list, saved addresses, live tracking, chat, push notifications
db.exec(`
  CREATE TABLE IF NOT EXISTS stores (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    address    TEXT NOT NULL,
    lat        REAL NOT NULL,
    lng        REAL NOT NULL,
    use_count  INTEGER NOT NULL DEFAULT 0,
    last_used  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (name COLLATE NOCASE, lat, lng)
  );
  CREATE TABLE IF NOT EXISTS store_uses (
    user_id   INTEGER NOT NULL REFERENCES users(id),
    store_id  INTEGER NOT NULL REFERENCES stores(id),
    used_at   TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, store_id)
  );
  CREATE TABLE IF NOT EXISTS saved_addresses (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id   INTEGER NOT NULL REFERENCES users(id),
    label     TEXT NOT NULL,
    address   TEXT NOT NULL,
    notes     TEXT,
    lat       REAL NOT NULL,
    lng       REAL NOT NULL,
    UNIQUE (user_id, label)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id   INTEGER NOT NULL REFERENCES orders(id),
    sender_id  INTEGER NOT NULL REFERENCES users(id),
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_messages_order ON messages(order_id, id);
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint  TEXT PRIMARY KEY,
    user_id   INTEGER NOT NULL REFERENCES users(id),
    keys      TEXT NOT NULL
  );
`);

// Columns added after step 2 (safe to run every start)
const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
for (const [col, type] of [['rider_lat', 'REAL'], ['rider_lng', 'REAL'], ['rider_heading', 'REAL'], ['rider_loc_at', 'TEXT'],
  ['picked_up_at', 'TEXT'], ['delivered_at', 'TEXT']]) {
  if (!orderCols.includes(col)) db.exec(`ALTER TABLE orders ADD COLUMN ${col} ${type}`);
}

// Step 3: admin role. SQLite can't edit a CHECK rule, so rebuild the users table once.
const usersSql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'users'").get().sql;
if (!usersSql.includes("'admin'")) {
  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    db.exec(`
      CREATE TABLE users_new (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT NOT NULL,
        phone         TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role          TEXT NOT NULL CHECK (role IN ('customer', 'rider', 'admin')),
        created_at    TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users_new SELECT * FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
  })();
  db.pragma('foreign_keys = ON');
}

// Stores: only admin-approved ones are shown to customers. Stores customers pin themselves
// are kept as "suggestions" (approved = 0) for the admin to review.
const storeCols = db.prepare('PRAGMA table_info(stores)').all().map((c) => c.name);
if (!storeCols.includes('approved')) db.exec('ALTER TABLE stores ADD COLUMN approved INTEGER NOT NULL DEFAULT 1');

export const dataDir_ = dataDir;
