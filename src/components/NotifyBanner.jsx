import { useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { enablePush, isIOS, pushState, subscribePush } from '../push.js';

// Shown every time the app opens until notifications are on. "Later" hides it for this visit only.
export default function NotifyBanner() {
  const { token, user } = useAuth();
  const [state, setState] = useState(pushState);
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('unamove.notifyLater') === '1');
  const [busy, setBusy] = useState(false);
  const [showHow, setShowHow] = useState(false);

  // Already allowed: make sure this device is registered with the server (e.g. after logging in again).
  useEffect(() => {
    if (state === 'on') subscribePush(token).catch(() => {});
  }, [state, token]);

  if (state === 'on' || state === 'unsupported' || hidden) return null;

  const why = user.role === 'rider' ? 'get new orders and customer messages' : 'know when your rider accepts, arrives and messages you';

  async function turnOn() {
    setBusy(true);
    try {
      setState(await enablePush(token));
    } catch {
      setState(pushState());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="notify-banner">
      <div className="notify-text">
        <strong>🔔 Turn on notifications</strong>
        {state === 'needs-install' && <span>On iPhone, first add Unamove to your Home Screen (Share → Add to Home Screen), then open it from there.</span>}
        {state === 'ask' && <span>So you {why}.</span>}
        {state === 'blocked' && (
          <span>
            Notifications are blocked. <button className="inline-link" onClick={() => setShowHow(!showHow)}>How to turn on</button>
            {showHow && (
              <span className="how">
                {isIOS()
                  ? 'Settings → Notifications → Unamove → Allow Notifications.'
                  : 'Tap the lock/ⓘ icon next to the address bar → Permissions → Notifications → Allow, then reload.'}
              </span>
            )}
          </span>
        )}
      </div>
      <div className="notify-actions">
        {state === 'ask' && <button className="btn btn-sm" onClick={turnOn} disabled={busy}>{busy ? '…' : 'Turn on'}</button>}
        <button className="link-btn dark small" onClick={() => { sessionStorage.setItem('unamove.notifyLater', '1'); setHidden(true); }}>Later</button>
      </div>
    </div>
  );
}
