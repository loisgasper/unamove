import { useEffect, useState } from 'react';

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

// Shows "Install Unamove" on Android (native prompt) and Add-to-Home-Screen steps on iPhone.
export default function InstallBanner() {
  const [deferred, setDeferred] = useState(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('unamove.installDismissed') === '1');

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setDeferred(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (dismissed || isStandalone()) return null;
  if (!deferred && !isIOS()) return null;

  const close = () => {
    localStorage.setItem('unamove.installDismissed', '1');
    setDismissed(true);
  };

  return (
    <div className="install-banner">
      <img src="/icons/icon-192.png" alt="" />
      <div className="install-text">
        <strong>Install Unamove</strong>
        {deferred ? (
          <span>Add it to your home screen for quick access.</span>
        ) : (
          <span>Tap Share, then "Add to Home Screen".</span>
        )}
      </div>
      {deferred && (
        <button className="btn btn-sm" onClick={() => deferred.prompt().then(() => setDeferred(null))}>
          Install
        </button>
      )}
      <button className="icon-btn" aria-label="Dismiss" onClick={close}>×</button>
    </div>
  );
}
