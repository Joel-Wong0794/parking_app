import { describe, expect, it } from 'vitest';
import { findDestinationCarpark } from './destination-carpark.js';

type Row = { id: string; name: string; distanceM: number };
const row = (id: string, name: string, distanceM: number): Row => ({ id, name, distanceM });
const find = (rows: Row[], label: string) => findDestinationCarpark(rows, label, (r) => r.name)?.id ?? null;

describe('findDestinationCarpark', () => {
  it('prefers a carpark named like the place, even if another is nearer', () => {
    const rows = [row('hdb', 'BLK 1 JURONG EAST STREET 13', 40), row('imm', 'IMM Building', 150)];
    expect(find(rows, 'IMM Building')).toBe('imm');
  });

  it('matches HDB blocks with or without "Blk"', () => {
    expect(find([row('a', 'BLK 285E TOH GUAN ROAD', 300)], '285E TOH GUAN ROAD')).toBe('a');
  });

  it('otherwise takes the nearest carpark within 100 m', () => {
    const rows = [row('near', 'Somewhere', 90), row('nearer', 'Elsewhere', 60), row('far', 'Far', 400)];
    expect(find(rows, 'Some Office Tower')).toBe('nearer');
  });

  it('finds nothing when no name matches and nothing is within 100 m', () => {
    expect(find([row('far', 'Far', 150)], 'Some Office Tower')).toBeNull();
  });
});
