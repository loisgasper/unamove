import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DEFAULT_CENTER } from '../format.js';
import { TILE_ATTRIBUTION, TILE_URL, pinIcon } from './MapView.jsx';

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
  const [stores, setStores] = useState({ recent: [], popular: [] });
  const [saved, setSaved] = useState([]);
  const [chosenStore, setChosenStore] = useState(null); // a store from our list, if picked
  const [gpsBusy, setGpsBusy] = useState(false);
  const [savedNotes, setNotesFromSaved] = useState(null);
  const storeLayer = useRef(null);
  const chosenRef = useRef(null);
  chosenRef.current = chosenStore;

  useEffect(() => {
    const start = initial || DEFAULT_CENTER;
    map.current = L.map(el.current, { zoomControl: false }).setView([start.lat, start.lng], initial ? 17 : 14);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map.current);
    map.current.on('movestart', () => setLooking(true));
    map.current.on('moveend', () => {
      const c = map.current.getCenter();
      setCenter({ lat: c.lat, lng: c.lng });
      clearTimeout(reverseTimer.current);
      const cs = chosenRef.current;
      if (cs && map.current.distance(c, [cs.lat, cs.lng]) < 15) {
        setAddress(cs.address);
        setLooking(false);
        return;
      }
      if (cs) setChosenStore(null);
      reverseTimer.current = setTimeout(() => {
        api(`/geo/reverse?lat=${c.lat}&lng=${c.lng}`, { token })
          .then((d) => setAddress(d.address))
          .finally(() => setLooking(false));
      }, 600);
    });
    storeLayer.current = L.layerGroup().addTo(map.current);
    if (!initial && kind === 'drop') useMyLocation();
    else if (!initial) map.current.fire('moveend');
    if (kind === 'store') {
      api(`/places/stores?lat=${start.lat}&lng=${start.lng}`, { token }).then(setStores).catch(() => {});
    } else {
      api('/places/addresses', { token }).then((d) => setSaved(d.addresses)).catch(() => {});
    }
    return () => {
      clearTimeout(reverseTimer.current);
      map.current.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Show our known stores as tappable orange pins.
  useEffect(() => {
    if (!storeLayer.current) return;
    storeLayer.current.clearLayers();
    const seen = new Set();
    for (const st of [...stores.recent, ...stores.popular]) {
      if (seen.has(st.id)) continue;
      seen.add(st.id);
      L.marker([st.lat, st.lng], { icon: pinIcon('store known', '🛒') })
        .bindTooltip(st.name, { direction: 'top', offset: [0, -36] })
        .on('click', () => chooseStore(st))
        .addTo(storeLayer.current);
    }
  }, [stores]); // eslint-disable-line react-hooks/exhaustive-deps

  function chooseStore(st) {
    setChosenStore(st);
    setAddress(st.address);
    setResults(null);
    map.current.setView([st.lat, st.lng], 17, { animate: false });
  }

  function chooseSaved(a) {
    setNotesFromSaved(a.notes);
    map.current.setView([a.lat, a.lng], 17, { animate: false });
  }

  function useMyLocation() {
    setMsg('');
    if (!navigator.geolocation || !window.isSecureContext) {
      setMsg('Location needs the secure (https) link. Move the map to your spot instead.');
      map.current.fire('moveend');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setGpsBusy(false);
        map.current.setView([p.coords.latitude, p.coords.longitude], 18, { animate: false });
        if (p.coords.accuracy > 60) setMsg(`GPS is rough here (about ${Math.round(p.coords.accuracy)} m). Drag the map to put the pin on your exact spot.`);
      },
      (err) => {
        setGpsBusy(false);
        setMsg(err.code === 1
          ? 'Location is blocked. Allow it in your browser settings, or drag the map to your spot.'
          : "Couldn't get your location. Drag the map to your spot instead.");
        map.current.fire('moveend');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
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

  const [newStoreName, setNewStoreName] = useState('');
  function startAddStore() {
    setNewStoreName(query.trim());
    setResults(null);
    setChosenStore(null);
  }

  async function confirm() {
    const name = chosenStore?.name || (kind === 'store' && newStoreName.trim()) || undefined;
    onConfirm({ ...center, address, name, notes: savedNotes });
  }

  function pick(r) {
    setResults(null);
    setQuery(r.name);
    if (kind === 'store') setNewStoreName(r.name); // also saves it to our own list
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
      {kind === 'drop' && (
        <div className="quick-row">
          <button className="chip gps" onClick={useMyLocation} disabled={gpsBusy}>◎ {gpsBusy ? 'Finding you…' : 'Use my current location'}</button>
          {saved.map((a) => (
            <button key={a.id} className="chip" onClick={() => chooseSaved(a)}>
              {a.label === 'Home' ? '🏠' : a.label === 'Work' ? '🏢' : '📍'} {a.label}
            </button>
          ))}
        </div>
      )}
      {kind === 'store' && (stores.recent.length > 0 || stores.popular.length > 0) && !results && (
        <div className="quick-row">
          {stores.recent.map((st) => (
            <button key={`r${st.id}`} className={`chip ${chosenStore?.id === st.id ? 'on' : ''}`} onClick={() => chooseStore(st)}>🕘 {st.name}</button>
          ))}
          {stores.popular.filter((st) => !stores.recent.some((r) => r.id === st.id)).slice(0, 8).map((st) => (
            <button key={`p${st.id}`} className={`chip ${chosenStore?.id === st.id ? 'on' : ''}`} onClick={() => chooseStore(st)}>⭐ {st.name}</button>
          ))}
        </div>
      )}
      {results && (
        <ul className="picker-results">
          {results.map((r, i) => (
            <li key={i}>
              <button onClick={() => (r.source === 'unamove' ? chooseStore(r) : pick(r))}>
                <b>{r.source === 'unamove' && <span className="own-tag">Unamove</span>}{r.name}</b><small>{r.address}</small>
              </button>
            </li>
          ))}
          {kind === 'store' && (
            <li className="add-store">
              <button onClick={startAddStore}>
                <b>📍 Can't find “{query.trim()}”? Pin it yourself</b>
                <small>Move the map so the pin is on the store, then confirm.</small>
              </button>
            </li>
          )}
          {kind !== 'store' && results.length === 0 && <li className="muted">No places found. Try another name, or move the map.</li>}
        </ul>
      )}
      <div className="picker-map">
        <div ref={el} className="map fill" />
        <div className={`pin pin-${kind} center-pin ${looking ? 'lifted' : ''}`}><span>{kind === 'store' ? '🛒' : ''}</span></div>
        <button className="locate-btn" aria-label="Use my location" onClick={useMyLocation}>◎</button>
      </div>
      <div className="picker-foot">
        {msg && <p className="error">{msg}</p>}
        {chosenStore && <p className="picker-store">🛒 {chosenStore.name}</p>}
        {kind === 'store' && !chosenStore && newStoreName !== '' && (
          <label className="new-store">
            Store name
            <input value={newStoreName} onChange={(e) => setNewStoreName(e.target.value)} maxLength={100} />
          </label>
        )}
        <p className="picker-address">{looking ? 'Finding address…' : address || 'Move the map to set the pin'}</p>
        <button className="btn" disabled={looking}
          onClick={confirm}>
          Confirm location
        </button>
      </div>
    </div>
  );
}
