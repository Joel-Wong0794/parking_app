import type { LatLng } from '../shared/domain/geo';

const KEEP_UPPERCASE = new Set(['MSCP', 'HDB', 'MRT', 'PH', 'SUN']);

/** "BLK 700 ANG MO KIO AVENUE 6" → "Blk 700 Ang Mo Kio Avenue 6". */
export function formatAddress(raw: string): string {
  return raw
    .toLowerCase()
    .split(' ')
    .map((word) =>
      KEEP_UPPERCASE.has(word.toUpperCase())
        ? word.toUpperCase()
        : word.replace(/^\p{L}/u, (c) => c.toUpperCase()),
    )
    .join(' ');
}

/**
 * Display name. HDB addresses and URA names arrive in capitals and are title-cased; mixed-case names
 * such as "Suntec City" are kept as published.
 */
export function carparkName(
  carpark: { source: 'hdb'; address: string } | { source: 'lta'; name: string },
): string {
  const raw = carpark.source === 'hdb' ? carpark.address : carpark.name;
  return raw === raw.toUpperCase() ? formatAddress(raw) : raw;
}

/** True for HDB multi-storey carparks, including mixed "SURFACE/MULTI-STOREY" ones. */
export function isMultiStorey(carpark: { source: 'hdb'; type: string } | { source: 'lta' }): boolean {
  return carpark.source === 'hdb' && carpark.type.toUpperCase().includes('MULTI-STOREY');
}

/** 240 → "S$2.40"; 0 → "Free" (never "S$0.00"). */
export function formatPrice(cents: number): string {
  return cents === 0 ? 'Free' : `S$${(cents / 100).toFixed(2)}`;
}

/** 480 → "480 m"; 1234 → "1.2 km". */
export function formatDistance(meters: number): string {
  const tens = Math.round(meters / 10) * 10;
  return tens < 1000 ? `${tens} m` : `${(meters / 1000).toFixed(1)} km`;
}

/** 500 → "500 m"; 1000 → "1 km". */
export function formatRadius(meters: number): string {
  return meters < 1000 ? `${meters} m` : `${meters / 1000} km`;
}

export function formatHours(hours: number): string {
  return `${hours}h`;
}

export function formatAgo(then: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return 'Updated just now';
  if (minutes < 60) return `Updated ${minutes} min ago`;
  return `Updated ${Math.floor(minutes / 60)} h ago`;
}

export const directionsUrl = ({ lat, lng }: LatLng) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

export const wazeUrl = ({ lat, lng }: LatLng) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
