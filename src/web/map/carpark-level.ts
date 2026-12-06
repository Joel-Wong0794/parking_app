import type { CarparkResult } from '../../shared/api-schemas';

/** How a carpark is built, as far as the map pin shows it. */
export type CarparkLevel = 'multi-storey' | 'surface' | 'basement' | 'unknown';

/**
 * From HDB's type text, e.g. "MULTI-STOREY CAR PARK". Mixed types count as the built structure, and a
 * covered carpark is at ground level. LTA and URA carparks publish no type.
 */
export function carparkLevel(row: CarparkResult): CarparkLevel {
  if (row.source !== 'hdb') return 'unknown';
  const type = row.type.toUpperCase();
  if (type.includes('BASEMENT')) return 'basement';
  if (type.includes('MULTI-STOREY') || type.includes('MECHANISED')) return 'multi-storey';
  if (type.includes('SURFACE') || type.includes('COVERED')) return 'surface';
  return 'unknown';
}

export const LEVEL_LABEL: Record<CarparkLevel, string | null> = {
  'multi-storey': 'Multi-storey',
  surface: 'Surface',
  basement: 'Basement',
  unknown: null,
};

const glyph = (paths: string) =>
  `<svg class="pw-pin-glyph" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;

/** Fixed SVG markup for the map pins (Leaflet builds that HTML outside React). */
export const LEVEL_GLYPH: Record<CarparkLevel, string> = {
  // A building with floors.
  'multi-storey': glyph('<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M5 9h14M5 15h14"/>'),
  // Parking bays on the ground.
  surface: glyph('<path d="M3 20h18M6 20v-8M12 20v-8M18 20v-8"/>'),
  // Ground line with an arrow going below it.
  basement: glyph('<path d="M3 6h18M12 9v11M8 16l4 4 4-4"/>'),
  // The parking "P".
  unknown: glyph('<path d="M8 21V3h5.5a4.5 4.5 0 0 1 0 9H8"/>'),
};
