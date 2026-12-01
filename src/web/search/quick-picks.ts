import type { Place } from '../../shared/api-schemas';

/** Shortcut destinations shown before the first search. They work even without OneMap search. */
export const QUICK_PICKS: Place[] = [
  {
    label: 'Ang Mo Kio Hub',
    address: '53 Ang Mo Kio Avenue 3',
    postal: '569933',
    lat: 1.3693,
    lng: 103.8484,
  },
  { label: 'Bishan MRT Station', address: '200 Bishan Road', postal: '579827', lat: 1.3511, lng: 103.8485 },
  {
    label: 'Tampines MRT Station',
    address: '20 Tampines Central 1',
    postal: '529538',
    lat: 1.3534,
    lng: 103.9452,
  },
];
