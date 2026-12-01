import { describe, expect, it } from 'vitest';
import { estimateCost } from './pricing.js';
import { fromSgLocalInput } from './sg-time.js';

const sg = (value: string) => fromSgLocalInput(value)!;

// Reference dates in Singapore: Sat 5 Dec, Sun 6 Dec, Mon 7 Dec 2026; Fri 25 Dec 2026 is Christmas.
const standard = { id: 'AM14', shortTerm: 'WHOLE DAY', freeParking: 'NO', nightParking: true };
const central = { id: 'HLM', shortTerm: 'WHOLE DAY', freeParking: 'NO', nightParking: true };
const sundayFree = { ...standard, freeParking: 'SUN & PH FR 7AM-10.30PM' };

const cents = (estimate: ReturnType<typeof estimateCost>) =>
  estimate.kind === 'priced' ? estimate.cents : `not-allowed: ${estimate.reason}`;

describe('estimateCost', () => {
  it('charges standard rate per 30-minute block', () => {
    expect(cents(estimateCost(standard, sg('2026-12-07T10:00'), 2))).toBe(240);
  });

  it('rounds a partial block up', () => {
    expect(cents(estimateCost(standard, sg('2026-12-07T10:00'), 1.25))).toBe(180);
  });

  it('changes costs consistently with duration (1h vs 4h)', () => {
    expect(cents(estimateCost(standard, sg('2026-12-07T10:00'), 1))).toBe(120);
    expect(cents(estimateCost(standard, sg('2026-12-07T10:00'), 4))).toBe(480);
  });

  it('splits a central-area visit at 5:00 pm', () => {
    const result = estimateCost(central, sg('2026-12-07T16:00'), 2);
    expect(result).toMatchObject({ kind: 'priced', cents: 120 + 120 + 60 + 60, basis: 'central' });
  });

  it('does not apply the central premium on Sunday', () => {
    expect(estimateCost(central, sg('2026-12-06T10:00'), 1)).toMatchObject({ cents: 120, basis: 'standard' });
  });

  it('caps one night at S$5 across 10:30 pm when night parking is offered', () => {
    // 22:00 day block (60) + 17 night blocks capped at 500 + 07:00 and 07:30 day blocks (120).
    const result = estimateCost(standard, sg('2026-12-07T22:00'), 10);
    expect(result).toMatchObject({ kind: 'priced', cents: 60 + 500 + 120, basis: 'night' });
  });

  it('does not cap the night when the carpark has no night parking scheme', () => {
    const result = estimateCost({ ...standard, nightParking: false }, sg('2026-12-07T22:00'), 10);
    expect(result).toMatchObject({ cents: 60 + 17 * 60 + 120, caveats: ['No night parking scheme here'] });
  });

  it('does not cap a short evening below the cap', () => {
    expect(estimateCost(standard, sg('2026-12-07T22:00'), 2)).toMatchObject({
      cents: 240,
      basis: 'standard',
    });
  });

  it('is free inside the Sunday free-parking window', () => {
    expect(estimateCost(sundayFree, sg('2026-12-06T10:00'), 2)).toMatchObject({ cents: 0, basis: 'free' });
  });

  it('is free on a public holiday', () => {
    expect(estimateCost(sundayFree, sg('2026-12-25T10:00'), 2)).toMatchObject({ cents: 0, basis: 'free' });
  });

  it('charges the part of a Sunday visit after the free window ends at 10:30 pm', () => {
    expect(estimateCost(sundayFree, sg('2026-12-06T22:00'), 1)).toMatchObject({
      cents: 60,
      basis: 'standard',
    });
  });

  it('is not free on a Saturday', () => {
    expect(cents(estimateCost(sundayFree, sg('2026-12-05T10:00'), 2))).toBe(240);
  });

  it('refuses season-only carparks', () => {
    expect(estimateCost({ ...standard, shortTerm: 'NO' }, sg('2026-12-07T10:00'), 1)).toEqual({
      kind: 'not-allowed',
      reason: 'Season parking only',
    });
  });

  it('refuses visits outside short-term parking hours', () => {
    const result = estimateCost({ ...standard, shortTerm: '7AM-7PM' }, sg('2026-12-07T18:30'), 1);
    expect(result).toEqual({ kind: 'not-allowed', reason: 'Short-term parking only 7:00 am to 7:00 pm' });
  });

  it('flags an unrecognised free-parking rule instead of guessing', () => {
    const result = estimateCost(
      { ...standard, freeParking: 'FREE ON FESTIVE DAYS' },
      sg('2026-12-06T10:00'),
      1,
    );
    expect(result).toMatchObject({
      cents: 120,
      caveats: ['Free-parking rule not recognised ("FREE ON FESTIVE DAYS")'],
    });
  });
});
