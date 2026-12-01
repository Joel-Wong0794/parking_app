import { describe, expect, it } from 'vitest';
import {
  formatMinuteOfDay,
  formatSgClock,
  fromSgLocalInput,
  parseSgTimestamp,
  toSgLocal,
  toSgLocalInput,
} from './sg-time.js';

describe('sg-time', () => {
  it('reads Singapore local date, weekday and minute from a UTC instant', () => {
    // 2026-12-06 16:30 UTC is Monday 7 Dec 00:30 in Singapore.
    expect(toSgLocal(new Date('2026-12-06T16:30:00Z'))).toEqual({
      date: '2026-12-07',
      dayOfWeek: 1,
      minuteOfDay: 30,
    });
  });

  it('parses a scheduled start as Singapore time whatever the device timezone', () => {
    expect(fromSgLocalInput('2026-12-07T10:00')?.toISOString()).toBe('2026-12-07T02:00:00.000Z');
    expect(fromSgLocalInput('not a date')).toBeNull();
  });

  it('round-trips datetime-local values', () => {
    expect(toSgLocalInput(fromSgLocalInput('2026-12-31T23:30')!)).toBe('2026-12-31T23:30');
  });

  it('treats data.gov.sg timestamps without an offset as Singapore time', () => {
    expect(parseSgTimestamp('2026-12-01T17:33:41')?.toISOString()).toBe('2026-12-01T09:33:41.000Z');
    expect(parseSgTimestamp('2026-12-01T17:33:41+08:00')?.toISOString()).toBe('2026-12-01T09:33:41.000Z');
    expect(parseSgTimestamp('garbage')).toBeNull();
  });

  it('formats 12-hour clock times with am/pm', () => {
    expect(formatMinuteOfDay(0)).toBe('12:00 am');
    expect(formatMinuteOfDay(720)).toBe('12:00 pm');
    expect(formatMinuteOfDay(1350)).toBe('10:30 pm');
    expect(formatSgClock(new Date('2026-12-01T03:41:00Z'))).toBe('11:41 am');
  });
});
