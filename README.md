# Unamove

Pasabuy-style courier app with real-time rider tracking. Mobile-first, installable on your phone's home screen.

## Run it on your Mac

You need **Node.js 20 or newer**. Check with `node -v`. If you don't have it, install it from https://nodejs.org (the LTS version).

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

## For development

`npm run dev` runs the server and the app with live reload (http://localhost:5173).

## What's in it so far (step 1: foundation)

- Customer and rider sign up / log in with PH mobile number and password
- Unamove logo, orange/black theme, installable app (PWA)
- Rider "Go online" button that reads the phone's GPS (to check location works on your phone)
- Server with a real-time channel ready for live tracking and chat

Data is stored in `data/unamove.db` on your laptop. Delete that file to start fresh.

## Pricing rules

- ₱40 base fare covers the first 4 km from the customer to the first store
- +₱10 for every extra km
- +₱20 for every additional store
- Unamove keeps a flat ₱5 per delivery
- Payment: COD or GCash (via PayMongo test mode, later)

## Roadmap

1. ✅ Foundation
2. Booking: multiple stores with item lists, map pins, live fare
3. Live rider tracking and chat
4. PayMongo (GCash) test payments, earnings, ready for Google Maps
