// Integrity checks on the committed dataset. These guard the monthly automated refresh
// (.github/workflows/refresh-data.yml): a bad upstream change fails CI on that pull request.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isInSingapore } from '../shared/domain/geo.js';
import { parseFreeParking, parseShortTermHours } from '../shared/domain/hours.js';
import { TARIFFS } from '../shared/domain/tariffs.js';
import { loadCarparks } from './carpark-data.js';

const carparks = loadCarparks();
const file = JSON.parse(readFileSync('data/carparks.json', 'utf8')) as { count: number };

describe('data/carparks.json', () => {
  it('holds a plausible number of carparks and a matching count header', () => {
    expect(carparks.length).toBeGreaterThan(2000);
    expect(file.count).toBe(carparks.length);
  });

  it('has unique carpark numbers', () => {
    const ids = carparks.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('places every carpark inside Singapore', () => {
    expect(carparks.filter((c) => !isInSingapore(c)).map((c) => c.id)).toEqual([]);
  });

  it('uses only short-term and free-parking rules the pricing engine understands', () => {
    const unknownShortTerm = carparks.filter((c) => parseShortTermHours(c.shortTerm).kind === 'unknown');
    const unknownFree = carparks.filter((c) => parseFreeParking(c.freeParking).kind === 'unknown');
    expect(unknownShortTerm.map((c) => `${c.id}: ${c.shortTerm}`)).toEqual([]);
    expect(unknownFree.map((c) => `${c.id}: ${c.freeParking}`)).toEqual([]);
  });

  it('contains every central-area carpark named in the tariff table', () => {
    const ids = new Set(carparks.map((c) => c.id));
    expect(TARIFFS.centralAreaCarparks.filter((id) => !ids.has(id))).toEqual([]);
  });

  it('records sensible gantry heights and deck counts', () => {
    for (const c of carparks) {
      if (c.gantryHeight !== null) expect(c.gantryHeight, c.id).toBeGreaterThan(1.5);
      expect(c.decks, c.id).toBeGreaterThanOrEqual(0);
    }
  });
});
