import { describe, expect, it } from 'vitest';
import { distanceMeters } from '../src/shared/domain/geo';
import { svy21ToLatLng } from './svy21';

describe('svy21ToLatLng', () => {
  it('maps the SVY21 false origin to the projection origin exactly', () => {
    const { lat, lng } = svy21ToLatLng(28001.642, 38744.572);
    expect(lat).toBeCloseTo(1.366666666666667, 9);
    expect(lng).toBeCloseTo(103.8333333333333, 9);
  });

  // x/y are real records from the HDB dataset. Expected lat/lng are approximate positions of the named
  // places (not survey-grade), so the tolerance is generous: it catches swapped axes, wrong projection
  // parameters or a wrong datum, which all move points by kilometres.
  const known = [
    {
      id: 'ACB',
      place: 'Albert Centre, Queen Street',
      x: 30314.7936,
      y: 31490.4942,
      lat: 1.3016,
      lng: 103.8553,
    },
    {
      id: 'ACM',
      place: 'Blk 98A Aljunied Crescent',
      x: 33758.4143,
      y: 33695.5198,
      lat: 1.3209,
      lng: 103.8859,
    },
    { id: 'HE12', place: 'Blk 78/81 Redhill Lane', x: 26367.5806, y: 30069.2434, lat: 1.2872, lng: 103.8173 },
    { id: 'TPM', place: 'Tanjong Pagar Plaza', x: 28999.272, y: 28661.7751, lat: 1.2765, lng: 103.8432 },
    {
      id: 'AM14',
      place: 'Blk 227 Ang Mo Kio St 23',
      x: 28777.0707,
      y: 38973.9528,
      lat: 1.3676,
      lng: 103.8394,
    },
  ];

  it.each(known)('places $id ($place) within 400 m of its known location', ({ x, y, lat, lng }) => {
    const p = svy21ToLatLng(x, y);
    expect(distanceMeters(p, { lat, lng })).toBeLessThan(400);
  });
});
