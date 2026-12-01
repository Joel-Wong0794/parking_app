import { formatMinuteOfDay } from './sg-time.js';

/** A daily time window in minutes since midnight. `end` is exclusive and may be 1440 (midnight). */
export type DailyWindow = { start: number; end: number };

export type ShortTermHours =
  | { kind: 'whole-day' }
  | { kind: 'window'; window: DailyWindow }
  | { kind: 'season-only' }
  | { kind: 'unknown'; raw: string };

export type FreeParkingRule =
  { kind: 'none' } | { kind: 'sundays-and-holidays'; window: DailyWindow } | { kind: 'unknown'; raw: string };

/** "7AM" → 420, "10.30PM" → 1350, "12PM" → 720, "12AM" → 0. Returns null if unrecognised. */
export function parseClock(text: string): number | null {
  const match = /^(\d{1,2})(?:[.:](\d{2}))?\s*(AM|PM)$/i.exec(text.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  const isPm = match[3]!.toUpperCase() === 'PM';
  return ((hour % 12) + (isPm ? 12 : 0)) * 60 + minute;
}

function parseWindow(text: string): DailyWindow | null {
  const [from, to, ...rest] = text.split('-');
  if (!from || !to || rest.length > 0) return null;
  const start = parseClock(from);
  const end = parseClock(to);
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}

export function isInWindow(minuteOfDay: number, window: DailyWindow): boolean {
  return minuteOfDay >= window.start && minuteOfDay < window.end;
}

/** Parses HDB `short_term_parking`: "WHOLE DAY", "7AM-10.30PM", "7AM-7PM", "NO". */
export function parseShortTermHours(raw: string): ShortTermHours {
  const text = raw.trim().toUpperCase();
  if (text === 'WHOLE DAY') return { kind: 'whole-day' };
  if (text === 'NO') return { kind: 'season-only' };
  const window = parseWindow(text);
  return window ? { kind: 'window', window } : { kind: 'unknown', raw };
}

/** Parses HDB `free_parking`: "NO", "SUN & PH FR 7AM-10.30PM", "SUN & PH FR 1PM-10.30PM". */
export function parseFreeParking(raw: string): FreeParkingRule {
  const text = raw.trim().toUpperCase();
  if (text === 'NO') return { kind: 'none' };
  const match = /^SUN & PH FR (.+)$/.exec(text);
  const window = match ? parseWindow(match[1]!) : null;
  return window ? { kind: 'sundays-and-holidays', window } : { kind: 'unknown', raw };
}

const describeWindow = ({ start, end }: DailyWindow) =>
  `${formatMinuteOfDay(start)} to ${formatMinuteOfDay(end)}`;

/** Plain-English short-term hours, e.g. "7:00 am to 7:00 pm". Unrecognised text is shown as-is. */
export function describeShortTermHours(raw: string): string {
  const rule = parseShortTermHours(raw);
  if (rule.kind === 'whole-day') return 'Whole day';
  if (rule.kind === 'season-only') return 'Season parking only';
  if (rule.kind === 'window') return describeWindow(rule.window);
  return raw;
}

/** Plain-English free-parking rule, e.g. "Sundays and public holidays, 7:00 am to 10:30 pm". */
export function describeFreeParking(raw: string): string {
  const rule = parseFreeParking(raw);
  if (rule.kind === 'none') return 'No';
  if (rule.kind === 'sundays-and-holidays')
    return `Sundays and public holidays, ${describeWindow(rule.window)}`;
  return raw;
}
