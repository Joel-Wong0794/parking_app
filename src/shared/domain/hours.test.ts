import { describe, expect, it } from 'vitest';
import { parseClock, parseFreeParking, parseShortTermHours } from './hours.js';

describe('parseClock', () => {
  it.each([
    ['7AM', 420],
    ['10.30PM', 1350],
    ['12PM', 720],
    ['12AM', 0],
    ['1PM', 780],
  ])('%s → %i', (text, minutes) => expect(parseClock(text)).toBe(minutes));

  it.each(['13PM', '7', 'noon', '7.75AM'])('rejects %s', (text) => expect(parseClock(text)).toBeNull());
});

describe('parseShortTermHours', () => {
  it('reads every value found in the HDB dataset', () => {
    expect(parseShortTermHours('WHOLE DAY')).toEqual({ kind: 'whole-day' });
    expect(parseShortTermHours('NO')).toEqual({ kind: 'season-only' });
    expect(parseShortTermHours('7AM-7PM')).toEqual({ kind: 'window', window: { start: 420, end: 1140 } });
    expect(parseShortTermHours('7AM-10.30PM')).toEqual({ kind: 'window', window: { start: 420, end: 1350 } });
  });

  it('keeps unrecognised text instead of guessing', () => {
    expect(parseShortTermHours('MON-FRI ONLY')).toEqual({ kind: 'unknown', raw: 'MON-FRI ONLY' });
  });
});

describe('parseFreeParking', () => {
  it('reads every value found in the HDB dataset', () => {
    expect(parseFreeParking('NO')).toEqual({ kind: 'none' });
    expect(parseFreeParking('SUN & PH FR 7AM-10.30PM')).toEqual({
      kind: 'sundays-and-holidays',
      window: { start: 420, end: 1350 },
    });
    expect(parseFreeParking('SUN & PH FR 1PM-10.30PM')).toEqual({
      kind: 'sundays-and-holidays',
      window: { start: 780, end: 1350 },
    });
  });

  it('treats unparseable text as unknown, not free', () => {
    expect(parseFreeParking('FREE ON FESTIVE DAYS')).toEqual({ kind: 'unknown', raw: 'FREE ON FESTIVE DAYS' });
  });
});
