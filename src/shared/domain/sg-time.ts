/**
 * Singapore time helpers. Singapore is UTC+8 all year with no daylight saving, so a fixed offset is exact
 * and independent of the device's timezone. Nothing here reads the device's local time zone.
 */
const SG_OFFSET_MS = 8 * 60 * 60 * 1000;

export type SgLocal = {
  /** "YYYY-MM-DD" in Singapore. */
  date: string;
  /** 0 = Sunday … 6 = Saturday. */
  dayOfWeek: number;
  /** Minutes since Singapore midnight, 0–1439. */
  minuteOfDay: number;
};

export function toSgLocal(instant: Date): SgLocal {
  const shifted = new Date(instant.getTime() + SG_OFFSET_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    dayOfWeek: shifted.getUTCDay(),
    minuteOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** Parses "YYYY-MM-DDTHH:mm" (an <input type="datetime-local"> value) as Singapore time. */
export function fromSgLocalInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - SG_OFFSET_MS);
}

/** Formats an instant as "YYYY-MM-DDTHH:mm" in Singapore time, for datetime-local inputs. */
export function toSgLocalInput(instant: Date): string {
  return new Date(instant.getTime() + SG_OFFSET_MS).toISOString().slice(0, 16);
}

/** Parses a data.gov.sg timestamp without offset (e.g. "2026-12-01T17:33:41") as Singapore time. */
export function parseSgTimestamp(value: string): Date | null {
  const date = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}+08:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "11:41 am" in Singapore time. */
export function formatSgClock(instant: Date): string {
  const { minuteOfDay } = toSgLocal(instant);
  return formatMinuteOfDay(minuteOfDay);
}

/** 1350 → "10:30 pm". */
export function formatMinuteOfDay(minuteOfDay: number): string {
  const hours24 = Math.floor(minuteOfDay / 60) % 24;
  const minutes = minuteOfDay % 60;
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes).padStart(2, '0')} ${hours24 < 12 ? 'am' : 'pm'}`;
}
