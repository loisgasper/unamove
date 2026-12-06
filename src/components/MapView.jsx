import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DEFAULT_CENTER } from '../format.js';

export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; OpenStreetMap';

export function pinIcon(kind, label = '') {
  return L.divIcon({
    className: '',
    html: `<div class="pin pin-${kind}"><span>${label}</span></div>`,
    iconSize: [34, 42],
    iconAnchor: [17, 42],
  });
}

// Top-down motorcycle in Unamove orange. The inner <g> is rotated to face the direction of travel.
const MOTO_SVG = `
<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
  <circle cx="24" cy="24" r="22" fill="#000" fill-opacity=".12"/>
  <g class="moto-rot" style="transform-origin:24px 24px">
    <rect x="21" y="5" width="6" height="9" rx="3" fill="#111"/>
    <rect x="21" y="34" width="6" height="9" rx="3" fill="#111"/>
    <rect x="13" y="12" width="22" height="3.5" rx="1.75" fill="#111"/>
    <path d="M24 9c4.5 0 7 4 7 9v12c0 5-3 9-7 9s-7-4-7-9V18c0-5 2.5-9 7-9z" fill="#ff7a00" stroke="#fff" stroke-width="2"/>
    <circle cx="24" cy="24" r="5.2" fill="#fff"/>
    <circle cx="24" cy="24" r="3.6" fill="#111"/>
    <path d="M24 2l4 5h-8z" fill="#ff7a00"/>
  </g>
</svg>`;
const riderIcon = L.divIcon({ className: 'moto-marker', html: MOTO_SVG, iconSize: [48, 48], iconAnchor: [24, 24] });

function bearing(a, b) {
  const t = (d) => (d * Math.PI) / 180;
  const y = Math.sin(t(b.lng - a.lng)) * Math.cos(t(b.lat));
  const x = Math.cos(t(a.lat)) * Math.sin(t(b.lat)) - Math.sin(t(a.lat)) * Math.cos(t(b.lat)) * Math.cos(t(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Map showing the drop-off (home pin), numbered store pins, an optional route line,
 * and an optional live rider marker that glides to each new position.
 * points: [{ lat, lng, kind: 'drop' | 'store', label }]
 */
export default function MapView({ points = [], line = null, rider = null, riderLine = null, height = 220 }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const riderMarker = useRef(null);
  const userMoved = useRef(false);
  const anim = useRef(null);
  const angle = useRef(0);
  const routeLayer = useRef(null);

  useEffect(() => {
    map.current = L.map(el.current, { zoomControl: false, attributionControl: true }).setView(
      [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], 13);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    map.current.on('dragstart zoomstart', (e) => { if (e.hard !== false && !map.current._fitting) userMoved.current = true; });
    return () => map.current.remove();
  }, []);

  function fit(extra = []) {
    const latlngs = [...points.filter((p) => Number.isFinite(p.lat)).map((p) => [p.lat, p.lng]), ...(line || []), ...extra];
    map.current._fitting = true;
    if (latlngs.length === 1) map.current.setView(latlngs[0], 15, { animate: false });
    else if (latlngs.length > 1) map.current.fitBounds(latlngs, { padding: [40, 40], maxZoom: 16, animate: false });
    map.current._fitting = false;
  }

  useEffect(() => {
    layer.current.clearLayers();
    if (line?.length > 1) L.polyline(line, { color: '#ff7a00', weight: 5, opacity: 0.85 }).addTo(layer.current);
    for (const p of points) {
      if (!Number.isFinite(p.lat)) continue;
      L.marker([p.lat, p.lng], { icon: pinIcon(p.kind, p.label) }).addTo(layer.current);
    }
    fit(rider ? [[rider.lat, rider.lng]] : []);
  }, [JSON.stringify(points), JSON.stringify(line)]); // eslint-disable-line react-hooks/exhaustive-deps

  function rotate(deg) {
    // turn the shortest way round (e.g. 350° -> 10° turns 20°, not 340°)
    let diff = ((deg - (angle.current % 360) + 540) % 360) - 180;
    angle.current += diff;
    const g = riderMarker.current?.getElement()?.querySelector('.moto-rot');
    if (g) g.style.transform = `rotate(${angle.current}deg)`;
  }

  // Live rider: glide smoothly from the last spot to the new one and face the travel direction.
  useEffect(() => {
    if (!rider) {
      riderMarker.current?.remove();
      riderMarker.current = null;
      return;
    }
    const to = { lat: rider.lat, lng: rider.lng };
    if (!riderMarker.current) {
      riderMarker.current = L.marker([to.lat, to.lng], { icon: riderIcon, zIndexOffset: 1000 }).addTo(map.current);
      if (Number.isFinite(rider.heading)) rotate(rider.heading);
      fit([[to.lat, to.lng]]);
      return;
    }
    const fromLL = riderMarker.current.getLatLng();
    const from = { lat: fromLL.lat, lng: fromLL.lng };
    const meters = map.current.distance(fromLL, [to.lat, to.lng]);
    if (meters > 3) rotate(bearing(from, to));
    else if (Number.isFinite(rider.heading)) rotate(rider.heading);
    cancelAnimationFrame(anim.current);
    const duration = meters > 2000 ? 0 : 3500; // about one GPS update; jump if it's a big gap
    const start = performance.now();
    const step = (now) => {
      const k = duration ? Math.min(1, (now - start) / duration) : 1;
      riderMarker.current?.setLatLng([from.lat + (to.lat - from.lat) * k, from.lng + (to.lng - from.lng) * k]);
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
    // keep the rider on screen unless the person is exploring the map themselves
    if (!userMoved.current && !map.current.getBounds().pad(-0.1).contains([to.lat, to.lng])) fit([[to.lat, to.lng]]);
    return () => cancelAnimationFrame(anim.current);
  }, [rider?.lat, rider?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rider's remaining route, drawn as a dashed line.
  useEffect(() => {
    routeLayer.current?.remove();
    routeLayer.current = riderLine?.length > 1
      ? L.polyline(riderLine, { color: '#111', weight: 4, opacity: 0.7, dashArray: '8 8' }).addTo(map.current)
      : null;
  }, [JSON.stringify(riderLine)]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="map" style={{ height }} />;
}
