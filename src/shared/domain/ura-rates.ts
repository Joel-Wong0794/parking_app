import { toSgLocal } from './sg-time.js';

/** One price: `cents` for every `perMinutes` (or part). `perMinutes` 0 means free. */
export type UraCharge = { cents: number; perMinutes: number };

/**
 * One time band of a URA carpark's car rates, from the URA Data Service. Times are minutes after
 * Singapore midnight; a band whose end is at or before its start runs past midnight. A day is null when
 * URA lists no rate for it in this band.
 */
export type UraRateBand = {
  start: number;
  end: number;
  weekday: UraCharge | null;
  saturday: UraCharge | null;
  sunday: UraCharge | null;
};

type DayType = 'weekday' | 'saturday' | 'sunday';

/** Blocks are priced every 30 minutes, the unit of almost every URA rate. */
const BLOCK_MINUTES = 30;
/** A charge covering 2 hours or more at once is a cap (e.g. "$5.00 per 510 mins" overnight). */
const CAP_FROM_MINUTES = 120;

const bandLength = (band: UraRateBand) => (band.end - band.start + 1440) % 1440 || 1440;
const inBand = (band: UraRateBand, minute: number) => (minute - band.start + 1440) % 1440 < bandLength(band);
const isCap = (charge: UraCharge) => charge.perMinutes >= CAP_FROM_MINUTES;

function dayType(date: Date, publicHolidays: readonly string[]): { day: DayType; date: string } {
  const local = toSgLocal(date);
  const day =
    local.dayOfWeek === 0 || publicHolidays.includes(local.date)
      ? 'sunday'
      : local.dayOfWeek === 6
        ? 'saturday'
        : 'weekday';
  return { day, date: local.date };
}

/**
 * Estimates a visit's charge in cents. The visit is split into 30-minute blocks (the last partial block is
 * charged in full) and each block is priced by the band and day it starts in. A cap band (such as the
 * overnight cap) limits the total of the blocks inside one occurrence of its window. Returns null when
 * some block has no listed rate, so the app never guesses.
 */
export function estimateUraCost(
  bands: readonly UraRateBand[],
  start: Date,
  hours: number,
  publicHolidays: readonly string[],
): number | null {
  const blockCount = Math.ceil((hours * 60) / BLOCK_MINUTES);
  let uncapped = 0;
  const capped = new Map<string, { sum: number; cap: number }>();

  for (let i = 0; i < blockCount; i++) {
    const at = new Date(start.getTime() + i * BLOCK_MINUTES * 60_000);
    const { minuteOfDay } = toSgLocal(at);
    const { day, date } = dayType(at, publicHolidays);
    const here = bands.filter((band) => inBand(band, minuteOfDay) && band[day] !== null);
    const rate = here.find((band) => !isCap(band[day]!));
    if (!rate) return null;
    const charge = rate[day]!;
    const cents = charge.perMinutes === 0 ? 0 : charge.cents * Math.ceil(BLOCK_MINUTES / charge.perMinutes);

    const capBand = here.find((band) => isCap(band[day]!));
    if (!capBand) {
      uncapped += cents;
      continue;
    }
    // One cap per occurrence of the window: blocks after midnight belong to the window that began the
    // evening before.
    const startedYesterday = minuteOfDay < capBand.start;
    const occurrence = `${capBand.start}@${startedYesterday ? previousDate(date) : date}`;
    const entry = capped.get(occurrence) ?? { sum: 0, cap: capBand[day]!.cents };
    entry.sum += cents;
    capped.set(occurrence, entry);
  }

  let total = uncapped;
  for (const { sum, cap } of capped.values()) total += Math.min(sum, cap);
  return total;
}

function previousDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** "$0.60 per 30 min", "Free", "$5.00 cap", or "No rate listed". */
export function describeCharge(charge: UraCharge | null): string {
  if (!charge) return 'No rate listed';
  if (charge.perMinutes === 0 || charge.cents === 0) return 'Free';
  const price = `$${(charge.cents / 100).toFixed(2)}`;
  return isCap(charge) ? `${price} cap` : `${price} per ${charge.perMinutes} min`;
}

/** One line per band for Details, merging days with the same price. */
export function describeBand(band: UraRateBand): string {
  const [weekday, saturday, sunday] = [band.weekday, band.saturday, band.sunday].map(describeCharge);
  if (weekday === saturday && saturday === sunday) return `${weekday}, every day`;
  if (weekday === saturday) return `Mon–Sat ${weekday}; Sun & PH ${sunday}`;
  return `Mon–Fri ${weekday}; Sat ${saturday}; Sun & PH ${sunday}`;
}
