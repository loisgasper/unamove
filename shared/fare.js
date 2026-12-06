// Unamove fare rules. Used by both the app (live preview) and the server (final price),
// so change them here only.
export const FARE = {
  baseFare: 40, // covers the first `freeKm` from the customer to the first store
  freeKm: 4,
  perExtraKm: 10, // each started km beyond freeKm
  perExtraStore: 20, // each store after the first
  platformFee: 5, // Unamove's flat cut per delivery
};

export function computeFare(distanceKm, storeCount) {
  const km = Math.round(Math.max(0, distanceKm) * 10) / 10;
  const extraKm = Math.max(0, Math.ceil(km - FARE.freeKm));
  const extraStores = Math.max(0, storeCount - 1);
  const distanceCharge = extraKm * FARE.perExtraKm;
  const storeCharge = extraStores * FARE.perExtraStore;
  const total = FARE.baseFare + distanceCharge + storeCharge;
  return {
    distanceKm: km,
    baseFare: FARE.baseFare,
    extraKm,
    distanceCharge,
    extraStores,
    storeCharge,
    total,
    platformFee: FARE.platformFee,
    riderEarning: total - FARE.platformFee,
  };
}

export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
