// Integrity checks on the committed dataset. These guard the monthly automated refresh
// (.github/workflows/refresh-data.yml): a bad upstream change fails CI on that pull request.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isInSingapore } from '../shared/domain/geo.js';
import { parseFreeParking, parseShortTermHours } from '../shared/domain/hours.js';
import { TARIFFS } from '../shared/domain/tariffs.js';
import { estimateMallCost, isEntryBarred } from '../shared/domain/mall-rates.js';
import { loadCarparks, loadSiteCarparks, loadUraCarparks, loadUraRates } from './carpark-data.js';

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

describe('data/site-carparks.json', () => {
  const sites = loadSiteCarparks();
  const site = (id: string) => sites.find((carpark) => carpark.id === id)!;
  const at = (local: string) => new Date(`${local}+08:00`);

  it('has unique ids and places every carpark inside Singapore', () => {
    expect(new Set(sites.map((s) => s.id)).size).toBe(sites.length);
    expect(sites.filter((s) => !isInSingapore(s)).map((s) => s.id)).toEqual([]);
  });

  // 8 Dec 2026 is a Tuesday, 13 Dec a Sunday. A listing nobody can price is a typo in the file.
  it('lists rates the app can price, by day and by night', () => {
    for (const { id, rates } of sites) {
      expect(estimateMallCost(rates, at('2026-12-08T18:00'), 2, []), id).toBeGreaterThan(0);
      expect(estimateMallCost(rates, at('2026-12-12T14:00'), 2, []), id).toBeGreaterThan(0);
      expect(estimateMallCost(rates, at('2026-12-13T14:00'), 2, []), id).toBeGreaterThan(0);
      expect(estimateMallCost(rates, at('2026-12-08T22:30'), 2, []), id).toBe(218);
    }
  });

  it('prices the National Cancer Centre at S$2.40 an hour, half on Sundays', () => {
    const { rates } = site('SITE-nccs');
    expect(estimateMallCost(rates, at('2026-12-08T10:00'), 2, [])).toBe(480);
    expect(estimateMallCost(rates, at('2026-12-13T10:00'), 2, [])).toBe(240);
  });

  it('keeps visitors out of SGH Carpark G on weekday daytimes', () => {
    expect(isEntryBarred(site('SITE-sgh-g').rates, at('2026-12-08T10:00'), [])).toBe(true);
    expect(isEntryBarred(site('SITE-sgh-g').rates, at('2026-12-12T10:00'), [])).toBe(false);
  });
});

describe('data/ura-carparks.json', () => {
  const uraCarparks = loadUraCarparks();

  it('places a plausible number of carparks inside Singapore, each once', () => {
    expect(uraCarparks.length).toBeGreaterThan(500);
    expect(new Set(uraCarparks.map((c) => c.id)).size).toBe(uraCarparks.length);
    expect(uraCarparks.filter((c) => !isInSingapore(c)).map((c) => c.id)).toEqual([]);
  });

  it('is recorded together with the rates, so every carpark has some', () => {
    const rates = loadUraRates();
    expect(uraCarparks.filter((c) => !rates[c.id.slice('URA-'.length)]).map((c) => c.id)).toEqual([]);
  });
});
