export type LatLng = { lat: number; lng: number };

/** Rough box around Singapore; anything outside is treated as an error or "not in Singapore". */
export const SINGAPORE_BOUNDS = { minLat: 1.15, maxLat: 1.5, minLng: 103.6, maxLng: 104.1 } as const;

/** Straight-line walking pace used for "approx. walk". Not a routed time. */
export const WALK_METERS_PER_MINUTE = 80;

const EARTH_RADIUS_M = 6_371_008.8;

export function isInSingapore({ lat, lng }: LatLng): boolean {
  const b = SINGAPORE_BOUNDS;
  return lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
}

/** Great-circle (haversine) distance in metres. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function walkMinutes(meters: number): number {
  return Math.max(1, Math.ceil(meters / WALK_METERS_PER_MINUTE));
}

/** Rounds a coordinate to 4 decimals (about 11 m) so we never send or cache a precise position. */
export function roundCoord(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

/** Cheap pre-filter before the exact distance check. */
export function isWithinBox(point: LatLng, center: LatLng, radiusM: number): boolean {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((center.lat * Math.PI) / 180));
  return Math.abs(point.lat - center.lat) <= dLat && Math.abs(point.lng - center.lng) <= dLng;
}
