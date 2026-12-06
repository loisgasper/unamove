import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { peso } from '../format.js';
import { FARE } from '../../shared/fare.js';
import MapView from '../components/MapView.jsx';
import LocationPicker from '../components/LocationPicker.jsx';

const MAX_STORES = 5;
const newStop = () => ({ name: '', lat: null, lng: null, address: '', items: [{ name: '', qty: 1 }], budget: '' });

export default function Book() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [dropoff, setDropoff] = useState(null);
  const [notes, setNotes] = useState('');
  const [stops, setStops] = useState([newStop()]);
  const [payment, setPayment] = useState('cod');
  const [picker, setPicker] = useState(null); // 'drop' | store index
  const [quote, setQuote] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedAs, setSavedAs] = useState('');

  async function saveAddress(label) {
    await api('/places/addresses', { method: 'POST', token, body: { ...dropoff, notes, label } }).catch(() => {});
    setSavedAs(label);
  }

  const located = stops.filter((s) => s.lat != null);
  const quoteKey = dropoff && located.length ? JSON.stringify([dropoff.lat, dropoff.lng, located.map((s) => [s.lat, s.lng])]) : '';

  useEffect(() => {
    if (!quoteKey) return setQuote(null);
    setQuoting(true);
    const t = setTimeout(() => {
      api('/orders/quote', { method: 'POST', token, body: { dropoff, stops: located } })
        .then(setQuote)
        .catch(() => setQuote(null))
        .finally(() => setQuoting(false));
    }, 300);
    return () => clearTimeout(t);
  }, [quoteKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateStop = (i, patch) => setStops(stops.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const updateItem = (i, k, patch) =>
    updateStop(i, { items: stops[i].items.map((it, j) => (j === k ? { ...it, ...patch } : it)) });
  const removeItem = (i, k) =>
    updateStop(i, { items: stops[i].items.length > 1 ? stops[i].items.filter((_, j) => j !== k) : [{ name: '', qty: 1 }] });

  const budgetTotal = stops.reduce((sum, s) => sum + (parseInt(s.budget, 10) || 0), 0);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      const { order } = await api('/orders', {
        method: 'POST',
        token,
        body: { dropoff: dropoff && { ...dropoff, notes }, stops, paymentMethod: payment },
      });
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (picker !== null) {
    const isDrop = picker === 'drop';
    const current = isDrop ? dropoff : stops[picker];
    return (
      <LocationPicker
        title={isDrop ? 'Where should we deliver?' : `Where is store ${picker + 1}?`}
        kind={isDrop ? 'drop' : 'store'}
        initial={current?.lat != null ? current : null}
        onClose={() => setPicker(null)}
        onConfirm={(loc) => {
          if (isDrop) {
            setDropoff(loc);
            if (loc.notes) setNotes(loc.notes);
            setSavedAs('');
          } else {
            updateStop(picker, { lat: loc.lat, lng: loc.lng, address: loc.address, ...(loc.name ? { name: loc.name } : {}) });
          }
          setPicker(null);
        }}
      />
    );
  }

  const mapPoints = [
    ...(dropoff ? [{ ...dropoff, kind: 'drop' }] : []),
    ...stops.map((s, i) => ({ lat: s.lat, lng: s.lng, kind: 'store', label: i + 1 })),
  ];

  return (
    <div className="page book">
      <header className="subbar">
        <button className="icon-btn light" aria-label="Back" onClick={() => navigate('/')}>←</button>
        <strong>Book a Pasabuy</strong>
      </header>

      {(dropoff || located.length > 0) && <MapView points={mapPoints} line={quote?.route} height={190} />}

      <main className="content">
        <section className="card">
          <h3>📍 Deliver to</h3>
          <button className="place-btn" onClick={() => setPicker('drop')}>
            {dropoff ? <><b>{dropoff.address}</b><small>Tap to change</small></> : <span className="placeholder">Set your delivery location</span>}
          </button>
          <input className="mt" placeholder="Landmark or notes for the rider (optional)" value={notes}
            onChange={(e) => setNotes(e.target.value)} maxLength={300} />
          {dropoff && (
            <div className="save-row">
              {savedAs ? <span className="muted small">✓ Saved as {savedAs}</span> : (
                <>
                  <span className="muted small">Save address:</span>
                  {['Home', 'Work'].map((l) => <button key={l} className="chip small" onClick={() => saveAddress(l)}>{l === 'Home' ? '🏠' : '🏢'} {l}</button>)}
                </>
              )}
            </div>
          )}
        </section>

        {stops.map((s, i) => (
          <section className="card store-card" key={i}>
            <div className="store-head">
              <h3><span className="num">{i + 1}</span> Store {i + 1}</h3>
              {stops.length > 1 && (
                <button className="link-btn dark" onClick={() => setStops(stops.filter((_, j) => j !== i))}>Remove</button>
              )}
            </div>
            <input placeholder="Store name (e.g. Jollibee SM City)" value={s.name}
              onChange={(e) => updateStop(i, { name: e.target.value })} maxLength={100} />
            <button className="place-btn mt" onClick={() => setPicker(i)}>
              {s.lat != null ? <><b>{s.address}</b><small>Tap to change</small></> : <span className="placeholder">Pin the store on the map</span>}
            </button>

            <p className="label mt">What to buy</p>
            <ul className="items">
              {s.items.map((it, k) => (
                <li key={k}>
                  <input className="qty" type="number" inputMode="numeric" min={1} max={99} value={it.qty}
                    aria-label="Quantity" onChange={(e) => updateItem(i, k, { qty: e.target.value })} />
                  <input placeholder={k === 0 ? 'e.g. 1pc Chickenjoy with rice' : 'Another item'} value={it.name}
                    onChange={(e) => updateItem(i, k, { name: e.target.value })} maxLength={120} />
                  <button className="icon-btn" aria-label="Remove item" onClick={() => removeItem(i, k)}>×</button>
                </li>
              ))}
            </ul>
            <button className="link-btn dark" onClick={() => updateStop(i, { items: [...s.items, { name: '', qty: 1 }] })}>
              + Add item
            </button>
            <label className="mt">
              Estimated cost of items (optional)
              <input type="number" inputMode="numeric" min={0} placeholder="₱" value={s.budget}
                onChange={(e) => updateStop(i, { budget: e.target.value })} />
            </label>
          </section>
        ))}

        {stops.length < MAX_STORES && (
          <button className="btn btn-outline" onClick={() => setStops([...stops, newStop()])}>
            + Add another store <small>(+{peso(FARE.perExtraStore)})</small>
          </button>
        )}

        <section className="card">
          <h3>Payment</h3>
          <div className="segmented" role="radiogroup">
            {[['cod', '💵 Cash (COD)'], ['gcash', '📱 GCash']].map(([v, label]) => (
              <button key={v} role="radio" aria-checked={payment === v} className={payment === v ? 'selected' : ''}
                onClick={() => setPayment(v)}>{label}</button>
            ))}
          </div>
          <p className="muted small">
            {payment === 'cod'
              ? 'Pay the rider in cash for the items and the delivery fee when they arrive.'
              : 'GCash payment will open after booking (coming in a later update).'}
          </p>
        </section>
        {error && <p className="error">{error}</p>}
      </main>

      <footer className="fare-bar">
        {showBreakdown && quote && (
          <ul className="fare-list compact">
            <li><span>Base fare (first {FARE.freeKm} km)</span><b>{peso(quote.fare.baseFare)}</b></li>
            <li><span>Extra distance ({quote.fare.extraKm} km × {peso(FARE.perExtraKm)})</span><b>{peso(quote.fare.distanceCharge)}</b></li>
            <li><span>Extra stores ({quote.fare.extraStores} × {peso(FARE.perExtraStore)})</span><b>{peso(quote.fare.storeCharge)}</b></li>
            {budgetTotal > 0 && <li><span>Items (your estimate)</span><b>~{peso(budgetTotal)}</b></li>}
          </ul>
        )}
        <div className="fare-row">
          <button className="fare-total" onClick={() => setShowBreakdown(!showBreakdown)} disabled={!quote}>
            <small>Delivery fee {quote && (showBreakdown ? '▾' : '▸')}</small>
            <b>{quoting ? '…' : quote ? peso(quote.fare.total) : '—'}</b>
            {quote && <small>{quote.fare.distanceKm} km to store 1{quote.estimated ? ' (approx.)' : ''}</small>}
          </button>
          <button className="btn" onClick={submit} disabled={busy || !quote}>
            {busy ? 'Booking…' : 'Book now'}
          </button>
        </div>
      </footer>
    </div>
  );
}
