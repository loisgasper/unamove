# Unamove

Pasabuy-style courier app with real-time rider tracking. Mobile-first, installable on your phone's home screen.

## Run it on your Mac

You need **Node.js 22.14 or newer**. Check with `node -v`. If you don't have it, install it from https://nodejs.org (the LTS version).

```bash
git clone https://github.com/loisgasper/unamove.git
cd unamove
git checkout claude/project-thread-2elwd0   # until this branch is merged
npm install
npm start
```

Open http://localhost:3000 on your Mac.

## Test it on your phone

Phones only share GPS with secure (`https://`) pages, so we use a free Cloudflare tunnel. No account is needed.

1. Install it once: `brew install cloudflared` (no Homebrew? see https://brew.sh)
2. Leave `npm start` running, open a **second Terminal tab** in the same folder, and run:
   ```bash
   npm run tunnel
   ```
3. It prints a link like `https://something-random.trycloudflare.com`. Open that on your phone.
4. To install: on **iPhone** open it in Safari, tap Share, then **Add to Home Screen**. On **Android** tap **Install** on the banner.

The link changes each time you restart the tunnel. Your laptop must stay on and awake while you test.

## Test accounts (skip sign up)

While testing, the login screen has **Test as customer**, **Test as rider** and **Test as admin** buttons. Or log in with:

- Customer: `09000000001` / `test1234`
- Rider: `09000000002` / `test1234`
- Admin: `09000000000` / `test1234`

These are switched off when the server runs with `NODE_ENV=production`.

## For development

`npm run dev` runs the server and the app with live reload (http://localhost:5173).

## What's in it so far

**Step 3: live tracking, chat, notifications, admin**

- Live tracking: while a rider has an active order, their phone sends GPS every ~4 seconds. The customer sees a motorcycle that glides along the map, turns to face the direction of travel, with the remaining route and an ETA. GPS is off when there's no active order, and only that order's customer sees it.
- Rider steps: Accepted → At the store (buying) → On the way → Delivered, plus a Directions button that opens Google Maps.
- Chat per order, with quick replies in Taglish, unread badge, and a call button.
- Phone/browser notifications: new orders (riders), rider accepted / buying / on the way / delivered (customers), and new chat messages. A banner asks every time the app opens until notifications are on. On iPhone, notifications need the app added to the Home Screen first.
- Delivery spot: "Use my current location" first, then drag to fine-tune. Save addresses as Home or Work.
- Stores: search checks the Unamove store list first, then OpenStreetMap. Recent and popular stores show as quick picks and pins. A customer can pin a store that isn't listed, for that order only. It goes to the admin as a suggestion.
- Admin account: manage the store list (add, edit, move pin, approve suggestions, delete) and see Unamove earnings and order counts.
- Login protection: max 5 wrong passwords per number per 15 minutes, and a random secret key made on first run (in `data/`).


**Step 2: booking**

- Book a Pasabuy with up to 5 stores, each with its own item list (quantity + item) and an optional cost estimate
- Pin places by moving the map under the pin, searching a place name, or using your GPS
- Live fare while booking, with a tap-to-see breakdown. The server re-checks the fare when the order is placed
- COD or GCash choice (GCash payment itself comes in step 4)
- Riders see new bookings appear instantly and tap Accept. The first rider to accept gets it, and the customer sees it right away
- Customers can cancel while no rider has accepted yet

**Step 1: foundation**

- Customer and rider sign up / log in with PH mobile number and password
- Unamove logo, orange/black theme, installable app (PWA)
- Rider "Go online" button that reads the phone's GPS (to check location works on your phone)
- Server with a real-time channel ready for live tracking and chat

Data is stored in `data/unamove.db` on your laptop. Delete that file to start fresh.

## Maps

Maps use free OpenStreetMap services: map tiles, OSRM for road distance, and Nominatim for place search and addresses. If the routing service is down, the app falls back to straight-line distance × 1.3 and marks the fare "approx.". These are fine for testing. Before launch we'll switch to Google Maps (or paid OSM hosting), which only means changing `server/geo.js` and the tile URL in `src/components/MapView.jsx`.

## Pricing rules

All fare numbers live in `shared/fare.js`. Change them there and both the app and the server follow.


- ₱40 base fare covers the first 4 km from the customer to the first store
- +₱10 for every started km past 4 km (4.1 km counts as 1 extra km)
- +₱20 for every additional store
- Unamove keeps a flat ₱5 per delivery
- Payment: COD or GCash (via PayMongo test mode, later)

## Roadmap

1. ✅ Foundation
2. ✅ Booking: multiple stores with item lists, map pins, live fare
3. ✅ Live rider tracking, chat, notifications, admin store list
4. PayMongo (GCash) test payments, earnings, ready for Google Maps
5. Safety and accounts: rider approval with ID, admin user management, forgot password
