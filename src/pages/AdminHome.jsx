import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { peso } from '../format.js';
import TopBar from '../components/TopBar.jsx';
import MapView from '../components/MapView.jsx';
import LocationPicker from '../components/LocationPicker.jsx';

export default function AdminHome() {
  const { token } = useAuth();
  const [summary, setSummary] = useState(null);
  const [stores, setStores] = useState([]);
  const [filter, setFilter] = useState('');
  const [picker, setPicker] = useState(null); // { mode: 'add' } | { mode: 'move', store }
  const [draft, setDraft] = useState(null); // store being added or edited
  const [error, setError] = useState('');

  const load = () => {
    api('/admin/summary', { token }).then(setSummary).catch(() => {});
    api('/places/admin/stores', { token }).then((d) => setStores(d.stores)).catch((e) => setError(e.message));
  };
  useEffect(load, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(
    () => stores.filter((s) => `${s.name} ${s.address}`.toLowerCase().includes(filter.toLowerCase())),
    [stores, filter]
  );
  const pending = shown.filter((s) => !s.approved);
  const approved = shown.filter((s) => s.approved);

  async function save() {
    setError('');
    try {
      if (draft.id) await api(`/places/admin/stores/${draft.id}`, { method: 'PUT', token, body: draft });
      else await api('/places/admin/stores', { method: 'POST', token, body: draft });
      setDraft(null);
      load();
    } catch (e) {
      setError(e.message);
    }
  }
  async function remove(st) {
    if (!window.confirm(`Delete “${st.name}” from the store list?`)) return;
    await api(`/places/admin/stores/${st.id}`, { method: 'DELETE', token });
    setDraft(null);
    load();
  }
  async function approve(st) {
    await api(`/places/admin/stores/${st.id}`, { method: 'PUT', token, body: { approved: true } });
    load();
  }

  if (picker) {
    return (
      <LocationPicker
        title={picker.mode === 'add' ? 'Pin the new store' : `Move “${draft?.name}”`}
        kind="store"
        initial={picker.mode === 'move' ? draft : null}
        onClose={() => setPicker(null)}
        onConfirm={(loc) => {
          setDraft((d) => ({ ...(d || {}), lat: loc.lat, lng: loc.lng, address: loc.address, name: d?.name || loc.name || '' }));
          setPicker(null);
        }}
      />
    );
  }

  return (
    <div className="page">
      <TopBar />
      <main className="content">
        <h2 className="greet">Admin</h2>
        {summary && (
          <div className="stat-grid">
            <div className="stat"><b>{peso(summary.unamoveEarnings)}</b><small>Unamove earnings</small></div>
            <div className="stat"><b>{summary.delivered}</b><small>Delivered</small></div>
            <div className="stat"><b>{summary.activeOrders + summary.openOrders}</b><small>Open / active</small></div>
            <div className="stat"><b>{summary.riders} / {summary.customers}</b><small>Riders / customers</small></div>
          </div>
        )}

        <section>
          <div className="section-head">
            <h3 className="section-title">Store list <span className="count">{stores.filter((s) => s.approved).length}</span></h3>
            <button className="btn btn-sm" onClick={() => { setDraft({ name: '' }); setPicker({ mode: 'add' }); }}>+ Add store</button>
          </div>
          <MapView height={200}
            points={stores.map((s) => ({ lat: s.lat, lng: s.lng, kind: s.approved ? 'store' : 'store pending', label: '' }))} />
          <input className="mt" type="search" placeholder="Filter stores" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </section>

        {draft && !picker && (
          <section className="card form">
            <h3>{draft.id ? 'Edit store' : 'New store'}</h3>
            <label>Store name<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={100} /></label>
            <button className="place-btn" onClick={() => setPicker({ mode: draft.lat != null ? 'move' : 'add' })}>
              {draft.lat != null ? <><b>{draft.address}</b><small>Tap to move pin</small></> : <span className="placeholder">Pin the store on the map</span>}
            </button>
            {error && <p className="error">{error}</p>}
            <div className="row-btns">
              <button className="btn" onClick={save} disabled={!draft.name?.trim() || draft.lat == null}>Save</button>
              <button className="btn btn-outline" onClick={() => { setDraft(null); setError(''); }}>Cancel</button>
            </div>
            {draft.id && <button className="link-btn danger" onClick={() => remove(draft)}>Delete store</button>}
          </section>
        )}

        {pending.length > 0 && (
          <section>
            <h3 className="section-title">Suggested by customers <span className="count">{pending.length}</span></h3>
            <p className="muted small">Stores customers pinned themselves. Approve to add them to everyone's list.</p>
            <ul className="store-rows">
              {pending.map((s) => (
                <li key={s.id}>
                  <button className="store-row" onClick={() => setDraft(s)}><b>{s.name}</b><small>{s.address} · booked {s.uses}×</small></button>
                  <button className="btn btn-sm" onClick={() => approve(s)}>Approve</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <ul className="store-rows">
            {approved.length === 0 && <li className="muted">No stores yet. Tap “+ Add store” to add local shops like cafes and markets.</li>}
            {approved.map((s) => (
              <li key={s.id}>
                <button className="store-row" onClick={() => setDraft(s)}><b>{s.name}</b><small>{s.address} · booked {s.uses}×</small></button>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
