// Loaded into the app's service worker. Shows notifications and opens the right page on tap.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json(); } catch { data = { title: 'Unamove', body: event.data?.text() }; }
  event.waitUntil((async () => {
    // If the person is already looking at that exact page, skip the popup.
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const onPage = wins.some((w) => w.visibilityState === 'visible' && data.url && new URL(w.url).pathname === data.url);
    if (onPage) return;
    await self.registration.showNotification(data.title || 'Unamove', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.tag,
      renotify: !!data.tag,
      vibrate: [120, 60, 120],
      data: { url: data.url || '/' },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if ('focus' in w) {
        await w.focus();
        return w.navigate ? w.navigate(url) : undefined;
      }
    }
    return clients.openWindow(url);
  })());
});
