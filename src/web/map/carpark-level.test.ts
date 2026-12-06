import { describe, expect, it } from 'vitest';
import type { CarparkResult } from '../../shared/api-schemas';
import { carparkLevel } from './carpark-level';

const hdb = (type: string) => ({ source: 'hdb', type }) as CarparkResult;

describe('carparkLevel', () => {
  it.each([
    ['MULTI-STOREY CAR PARK', 'multi-storey'],
    ['SURFACE/MULTI-STOREY CAR PARK', 'multi-storey'],
    ['MECHANISED CAR PARK', 'multi-storey'],
    ['MECHANISED AND SURFACE CAR PARK', 'multi-storey'],
    ['SURFACE CAR PARK', 'surface'],
    ['COVERED CAR PARK', 'surface'],
    ['BASEMENT CAR PARK', 'basement'],
    ['SOMETHING NEW', 'unknown'],
  ])('reads %s as %s', (type, level) => {
    expect(carparkLevel(hdb(type))).toBe(level);
  });

  it('has no type for LTA and URA carparks', () => {
    expect(carparkLevel({ source: 'lta' } as CarparkResult)).toBe('unknown');
  });
});
