import { Router } from 'express';
import { haversineKm } from '../shared/fare.js';
import { requireAuth } from './auth.js';
import { searchOwnStores } from './places.js';

// Free OpenStreetMap services for now. Swap these for Google Maps later
// (Directions + Geocoding) without touching the rest of the app.
const OSRM = process.env.OSRM_URL || 'https://router.project-osrm.org';
const NOMINATIM = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
const UA = 'Unamove/0.1 (local development)';
const ROAD_FACTOR = 1.3; // straight line -> rough road distance, used only if routing is down

/** Road distance in km between two points, plus the route line for the map. */
export async function routeKm(from, to) {
  try {
    const url = `${OSRM}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) });
    const data = await res.json();
    const r = data.routes?.[0];
    if (!r) throw new Error('no route');
    return {
      km: r.distance / 1000,
      line: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      estimated: false,
    };
  } catch {
    return { km: haversineKm(from, to) * ROAD_FACTOR, line: [[from.lat, from.lng], [to.lat, to.lng]], estimated: true };
  }
}

/** Road route through several points (rider -> stores -> customer). Returns km, minutes and the line. */
export async function routeVia(points) {
  try {
    const coords = points.map((p) => `${p.lng},${p.lat}`).join(';');
    const res = await fetch(`${OSRM}/route/v1/driving/${coords}?overview=simplified&geometries=geojson`, {
      headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000),
    });
    const r = (await res.json()).routes?.[0];
    if (!r) throw new Error('no route');
    return { km: r.distance / 1000, minutes: r.duration / 60, line: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]), estimated: false };
  } catch {
    let km = 0;
    for (let i = 1; i < points.length; i++) km += haversineKm(points[i - 1], points[i]) * ROAD_FACTOR;
    return { km, minutes: (km / 25) * 60, line: points.map((p) => [p.lat, p.lng]), estimated: true }; // ~25 km/h city riding
  }
}

// Nominatim allows at most 1 request per second, so queue and cache.
const cache = new Map();
let last = 0;
async function nominatim(path) {
  if (cache.has(path)) return cache.get(path);
  const wait = Math.max(0, last + 1100 - Date.now());
  last = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const res = await fetch(`${NOMINATIM}${path}`, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`geocoder ${res.status}`);
  const data = await res.json();
  if (cache.size > 500) cache.clear();
  cache.set(path, data);
  return data;
}

const shortAddress = (a = {}, fallback = '') =>
  [a.amenity || a.shop || a.building, a.house_number && a.road ? `${a.house_number} ${a.road}` : a.road,
    a.suburb || a.village || a.neighbourhood, a.city || a.town || a.municipality]
    .filter(Boolean).slice(0, 3).join(', ') || fallback;

export const geoRouter = Router();
geoRouter.use(requireAuth);

geoRouter.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 3) return res.json({ results: [] });
  const near = req.query.lat && req.query.lng
    ? `&viewbox=${+req.query.lng - 0.3},${+req.query.lat + 0.3},${+req.query.lng + 0.3},${+req.query.lat - 0.3}`
    : '';
  const center = { lat: +req.query.lat, lng: +req.query.lng };
  const own = searchOwnStores(q, center).map((s) => ({ ...s, source: 'unamove' }));
  try {
    const data = await nominatim(`/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=ph${near}&q=${encodeURIComponent(q)}`);
    res.json({
      results: [...own, ...data.map((d) => ({
        name: d.name || d.display_name.split(',')[0],
        address: shortAddress(d.address, d.display_name),
        lat: +d.lat,
        lng: +d.lon,
        source: 'osm',
      }))],
    });
  } catch {
    if (own.length) return res.json({ results: own });
    res.status(502).json({ error: 'Search is unavailable right now. Move the map to place the pin instead.' });
  }
});

geoRouter.get('/reverse', async (req, res) => {
  const lat = (+req.query.lat).toFixed(5);
  const lng = (+req.query.lng).toFixed(5);
  try {
    const d = await nominatim(`/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat}&lon=${lng}`);
    res.json({ address: shortAddress(d.address, d.display_name) });
  } catch {
    res.json({ address: `Pinned location (${lat}, ${lng})` });
  }
});
