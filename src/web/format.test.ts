import { describe, expect, it } from 'vitest';
import {
  carparkName,
  formatAddress,
  isMultiStorey,
  formatAgo,
  formatDistance,
  formatPrice,
  formatRadius,
} from './format';

describe('format', () => {
  it('title-cases HDB addresses but keeps acronyms', () => {
    expect(formatAddress('BLK 1/6 TANJONG PAGAR MSCP')).toBe('Blk 1/6 Tanjong Pagar MSCP');
  });

  it('shows Free instead of S$0.00', () => {
    expect(formatPrice(0)).toBe('Free');
    expect(formatPrice(240)).toBe('S$2.40');
  });

  it('formats distances and radii', () => {
    expect(formatDistance(482)).toBe('480 m');
    expect(formatDistance(1234)).toBe('1.2 km');
    expect(formatRadius(500)).toBe('500 m');
    expect(formatRadius(2000)).toBe('2 km');
  });

  it('describes data age', () => {
    const now = new Date('2026-12-01T03:41:00Z');
    expect(formatAgo(new Date('2026-12-01T03:40:30Z'), now)).toBe('Updated just now');
    expect(formatAgo(new Date('2026-12-01T03:27:00Z'), now)).toBe('Updated 14 min ago');
    expect(formatAgo(new Date('2026-12-01T01:00:00Z'), now)).toBe('Updated 2 h ago');
  });
});

describe('format edge cases', () => {
  it('never shows "1000 m": distances that round up to 1 km switch to km', () => {
    expect(formatDistance(994)).toBe('990 m');
    expect(formatDistance(995)).toBe('1.0 km');
    expect(formatDistance(999)).toBe('1.0 km');
  });

  it('shows prices to the cent', () => {
    expect(formatPrice(500)).toBe('S$5.00');
    expect(formatPrice(1)).toBe('S$0.01');
  });

  it('treats a server clock slightly ahead of the device as "just now"', () => {
    const now = new Date('2026-12-01T03:41:00Z');
    expect(formatAgo(new Date('2026-12-01T03:42:00Z'), now)).toBe('Updated just now');
  });
});

describe('carparkName', () => {
  it('title-cases names published in capitals and keeps mixed-case names', () => {
    expect(carparkName({ source: 'hdb', address: 'BLK 700 ANG MO KIO AVENUE 6' })).toBe(
      'Blk 700 Ang Mo Kio Avenue 6',
    );
    expect(carparkName({ source: 'lta', name: 'ANGULLIA PARK OFF ST' })).toBe('Angullia Park Off St');
    expect(carparkName({ source: 'lta', name: 'Suntec City' })).toBe('Suntec City');
  });

  it('marks HDB multi-storey carparks only', () => {
    expect(isMultiStorey({ source: 'hdb', type: 'MULTI-STOREY CAR PARK' })).toBe(true);
    expect(isMultiStorey({ source: 'hdb', type: 'SURFACE/MULTI-STOREY CAR PARK' })).toBe(true);
    expect(isMultiStorey({ source: 'hdb', type: 'SURFACE CAR PARK' })).toBe(false);
    expect(isMultiStorey({ source: 'hdb', type: 'BASEMENT CAR PARK' })).toBe(false);
    expect(isMultiStorey({ source: 'lta' })).toBe(false);
  });
});
