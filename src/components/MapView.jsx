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

/**
 * Read-only map showing the drop-off (home pin), numbered store pins and an optional route line.
 * points: [{ lat, lng, kind: 'drop' | 'store' | 'rider', label }]
 */
export default function MapView({ points = [], line = null, height = 220 }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);

  useEffect(() => {
    map.current = L.map(el.current, { zoomControl: false, attributionControl: true }).setView(
      [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], 13);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => map.current.remove();
  }, []);

  useEffect(() => {
    layer.current.clearLayers();
    const latlngs = [];
    if (line?.length > 1) {
      L.polyline(line, { color: '#ff7a00', weight: 5, opacity: 0.85 }).addTo(layer.current);
      latlngs.push(...line);
    }
    for (const p of points) {
      if (!Number.isFinite(p.lat)) continue;
      L.marker([p.lat, p.lng], { icon: pinIcon(p.kind, p.label) }).addTo(layer.current);
      latlngs.push([p.lat, p.lng]);
    }
    if (latlngs.length === 1) map.current.setView(latlngs[0], 15, { animate: false });
    else if (latlngs.length > 1) map.current.fitBounds(latlngs, { padding: [40, 40], maxZoom: 16, animate: false });
  }, [JSON.stringify(points), JSON.stringify(line)]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="map" style={{ height }} />;
}
