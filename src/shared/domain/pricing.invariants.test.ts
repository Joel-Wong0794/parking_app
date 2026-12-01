// Property-style checks: run the pricing engine over every distinct carpark rule in the real dataset and
// every 30-minute start in a week that includes a public holiday. Each rule below must hold everywhere.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CarparkInfo } from './carpark.js';
import { estimateCost } from './pricing.js';
import { fromSgLocalInput } from './sg-time.js';
import { TARIFFS } from './tariffs.js';

const { carparks } = JSON.parse(readFileSync('data/carparks.json', 'utf8')) as { carparks: CarparkInfo[] };

// One representative carpark per distinct rule combination, plus a central-area one.
const byRule = new Map<string, CarparkInfo>();
for (const c of carparks) {
  const central = TARIFFS.centralAreaCarparks.includes(c.id);
  byRule.set(`${c.shortTerm}|${c.freeParking}|${c.nightParking}|${central}`, c);
}
const samples = [...byRule.values()];

// Mon 21 Dec 2026 00:00 → Sun 27 Dec 2026 23:30 (Fri 25 Dec is Christmas), every 30 minutes.
const weekStart = fromSgLocalInput('2026-12-21T00:00')!.getTime();
const starts = Array.from({ length: 7 * 48 }, (_, i) => new Date(weekStart + i * 30 * 60_000));
const DURATIONS = [0.5, 1, 1.5, 2, 3, 4, 6, 8, 12];

const priced = (c: CarparkInfo, start: Date, hours: number) => {
  const estimate = estimateCost(c, start, hours);
  return estimate.kind === 'priced' ? estimate : null;
};

describe('pricing invariants over the real dataset', () => {
  it('covers several rule combinations', () => {
    expect(samples.length).toBeGreaterThanOrEqual(6);
  });

  it('never charges less for a longer stay starting at the same time', () => {
    for (const c of samples)
      for (const start of starts) {
        let previous = 0;
        for (const hours of DURATIONS) {
          const estimate = priced(c, start, hours);
          if (!estimate) break; // once a stay runs outside allowed hours, longer ones do too
          expect(estimate.cents, `${c.id} from ${start.toISOString()} for ${hours}h`).toBeGreaterThanOrEqual(
            previous,
          );
          previous = estimate.cents;
        }
      }
  });

  it('charges whole cents in multiples of the standard block, and never above the central rate', () => {
    for (const c of samples)
      for (const start of starts)
        for (const hours of DURATIONS) {
          const estimate = priced(c, start, hours);
          if (!estimate) continue;
          const blocks = Math.ceil((hours * 60) / TARIFFS.blockMinutes);
          expect(Number.isInteger(estimate.cents)).toBe(true);
          expect(estimate.cents).toBeLessThanOrEqual(blocks * TARIFFS.centralCentsPerBlock);
          // The night cap (S$5) is the only charge that is not a multiple of 60 cents.
          if (estimate.basis !== 'night') expect(estimate.cents % TARIFFS.standardCentsPerBlock).toBe(0);
        }
  });

  it('labels a stay "free" exactly when it costs nothing', () => {
    for (const c of samples)
      for (const start of starts) {
        const estimate = priced(c, start, 2);
        if (!estimate) continue;
        expect(estimate.basis === 'free', `${c.id} ${start.toISOString()}`).toBe(estimate.cents === 0);
      }
  });

  it('refuses season-only carparks at every time of the week', () => {
    const seasonOnly = samples.filter((c) => c.shortTerm === 'NO');
    expect(seasonOnly.length).toBeGreaterThan(0);
    for (const c of seasonOnly)
      for (const start of starts) expect(estimateCost(c, start, 1).kind).toBe('not-allowed');
  });

  it('caps each night separately: two overnight stays cost at most two caps plus daytime blocks', () => {
    const night = { id: 'X1', shortTerm: 'WHOLE DAY', freeParking: 'NO', nightParking: true };
    // Mon 10:30 pm for 32.5 hours → Wed 7:00 am: two full nights and one full day (7am–10:30pm).
    const estimate = estimateCost(night, fromSgLocalInput('2026-12-07T22:30')!, 32.5);
    const dayBlocks = (22.5 - 7) * 2;
    expect(estimate).toMatchObject({
      kind: 'priced',
      cents: 2 * TARIFFS.night.capCents + dayBlocks * 60,
      basis: 'night',
    });
  });
});
