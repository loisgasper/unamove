import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DEFAULT_CENTER } from '../format.js';
import { TILE_ATTRIBUTION, TILE_URL } from './MapView.jsx';

/**
 * Full-screen "move the map under the pin" picker, like ride-hailing apps.
 * Calls onConfirm({ lat, lng, address }) or onClose().
 */
export default function LocationPicker({ title, kind = 'store', initial, onConfirm, onClose }) {
  const { token } = useAuth();
  const el = useRef(null);
  const map = useRef(null);
  const [center, setCenter] = useState(initial || DEFAULT_CENTER);
  const [address, setAddress] = useState(initial?.address || '');
  const [looking, setLooking] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [msg, setMsg] = useState('');
  const reverseTimer = useRef(null);

  useEffect(() => {
    const start = initial || DEFAULT_CENTER;
    map.current = L.map(el.current, { zoomControl: false }).setView([start.lat, start.lng], initial ? 17 : 14);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map.current);
    map.current.on('movestart', () => setLooking(true));
    map.current.on('moveend', () => {
      const c = map.current.getCenter();
      setCenter({ lat: c.lat, lng: c.lng });
      clearTimeout(reverseTimer.current);
      reverseTimer.current = setTimeout(() => {
        api(`/geo/reverse?lat=${c.lat}&lng=${c.lng}`, { token })
          .then((d) => setAddress(d.address))
          .finally(() => setLooking(false));
      }, 600);
    });
    if (!initial && kind === 'drop') useMyLocation();
    else if (!initial) map.current.fire('moveend');
    return () => {
      clearTimeout(reverseTimer.current);
      map.current.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function useMyLocation() {
    setMsg('');
    if (!navigator.geolocation || !window.isSecureContext) {
      setMsg('Location needs the secure (https) link. Move the map to your spot instead.');
      map.current.fire('moveend');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => map.current.setView([p.coords.latitude, p.coords.longitude], 17, { animate: false }),
      () => {
        setMsg("Couldn't get your location. Move the map to your spot instead.");
        map.current.fire('moveend');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function search(e) {
    e.preventDefault();
    if (query.trim().length < 3) return;
    setSearching(true);
    setMsg('');
    try {
      const c = map.current.getCenter();
      const d = await api(`/geo/search?q=${encodeURIComponent(query)}&lat=${c.lat}&lng=${c.lng}`, { token });
      setResults(d.results);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSearching(false);
    }
  }

  function pick(r) {
    setResults(null);
    setQuery(r.name);
    map.current.setView([r.lat, r.lng], 17, { animate: false });
  }

  return (
    <div className="picker">
      <div className="picker-head">
        <button className="icon-btn light" aria-label="Back" onClick={onClose}>←</button>
        <strong>{title}</strong>
      </div>
      <form className="picker-search" onSubmit={search}>
        <input type="search" placeholder="Search a place (e.g. SM City)" value={query}
          onChange={(e) => setQuery(e.target.value)} enterKeyHint="search" />
        <button className="btn btn-sm" disabled={searching}>{searching ? '…' : 'Search'}</button>
      </form>
      {results && (
        <ul className="picker-results">
          {results.length === 0 && <li className="muted">No places found. Try another name, or move the map.</li>}
          {results.map((r, i) => (
            <li key={i}><button onClick={() => pick(r)}><b>{r.name}</b><small>{r.address}</small></button></li>
          ))}
        </ul>
      )}
      <div className="picker-map">
        <div ref={el} className="map fill" />
        <div className={`pin pin-${kind} center-pin ${looking ? 'lifted' : ''}`}><span>{kind === 'store' ? '🛒' : ''}</span></div>
        <button className="locate-btn" aria-label="Use my location" onClick={useMyLocation}>◎</button>
      </div>
      <div className="picker-foot">
        {msg && <p className="error">{msg}</p>}
        <p className="picker-address">{looking ? 'Finding address…' : address || 'Move the map to set the pin'}</p>
        <button className="btn" disabled={looking} onClick={() => onConfirm({ ...center, address })}>
          Confirm location
        </button>
      </div>
    </div>
  );
}
