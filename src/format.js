export const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH')}`;

export const STATUS = {
  open: { label: 'Looking for a rider', tone: 'wait' },
  accepted: { label: 'Rider on the way to the store', tone: 'go' },
  buying: { label: 'Rider is buying your items', tone: 'go' },
  on_the_way: { label: 'On the way to you', tone: 'go' },
  delivered: { label: 'Delivered', tone: 'done' },
  cancelled: { label: 'Cancelled', tone: 'off' },
};

export const DEFAULT_CENTER = { lat: 10.7202, lng: 122.5621 }; // Iloilo City

export function timeAgo(sqlDate) {
  const t = new Date(sqlDate.replace(' ', 'T') + 'Z').getTime();
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} hr ago` : new Date(t).toLocaleDateString('en-PH');
}
