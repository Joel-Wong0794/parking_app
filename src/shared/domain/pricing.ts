import type { CarparkInfo } from './carpark.js';
import { describeShortTermHours, isInWindow, parseFreeParking, parseShortTermHours } from './hours.js';
import { toSgLocal } from './sg-time.js';
import { TARIFFS, type Tariffs } from './tariffs.js';

/**
 * 'ura': from a URA carpark's own published rates. 'listed': from a carpark's rates on LTA OneMotoring or
 * on its operator's own page.
 * Neither uses the HDB tariff.
 */
export type CostBasis = 'free' | 'standard' | 'central' | 'night' | 'ura' | 'listed';

export type CostEstimate =
  | { kind: 'priced'; cents: number; basis: CostBasis; caveats: string[] }
  | { kind: 'not-allowed'; reason: string }
  /**
   * No rate to estimate from: no URA rates or OneMotoring listing, or rates that don't cover the whole
   * visit or are too complex to price (OneMotoring text is then shown in Details). Ranked after priced
   * carparks.
   */
  | { kind: 'unlisted' };

export const UNLISTED: CostEstimate = { kind: 'unlisted' };

/** What estimateCost can return: an HDB carpark always has a rate or a reason it can't be used. */
export type HdbCostEstimate = Exclude<CostEstimate, { kind: 'unlisted' }>;

type PricedCarpark = Pick<CarparkInfo, 'id' | 'shortTerm' | 'freeParking' | 'nightParking'>;

/**
 * Estimates the parking charge for a visit.
 *
 * The visit is split into 30-minute blocks (the last partial block is charged in full). Each block is
 * priced by the rule in force when it starts, so a visit crossing 5:00 pm or 10:30 pm is split there.
 * Night blocks (10:30 pm–7:00 am) are summed per night and capped when the carpark offers night parking.
 */
export function estimateCost(
  carpark: PricedCarpark,
  start: Date,
  hours: number,
  tariffs: Tariffs = TARIFFS,
): HdbCostEstimate {
  const shortTerm = parseShortTermHours(carpark.shortTerm);
  if (shortTerm.kind === 'season-only') return { kind: 'not-allowed', reason: 'Season parking only' };

  const freeRule = parseFreeParking(carpark.freeParking);
  const isCentral = tariffs.centralAreaCarparks.includes(carpark.id);
  const holidays = new Set(tariffs.publicHolidays);
  const blockMs = tariffs.blockMinutes * 60_000;
  const blockCount = Math.ceil((hours * 60) / tariffs.blockMinutes);

  let dayCents = 0;
  const nightCents = new Map<string, number>();
  let usedCentralRate = false;
  let usedFreeBlock = false;
  let hasNightBlocks = false;

  for (let i = 0; i < blockCount; i++) {
    const local = toSgLocal(new Date(start.getTime() + i * blockMs));

    if (shortTerm.kind === 'window' && !isInWindow(local.minuteOfDay, shortTerm.window)) {
      return {
        kind: 'not-allowed',
        reason: `Short-term parking only ${describeShortTermHours(carpark.shortTerm)}`,
      };
    }

    const isSundayOrHoliday = local.dayOfWeek === 0 || holidays.has(local.date);
    if (
      freeRule.kind === 'sundays-and-holidays' &&
      isSundayOrHoliday &&
      isInWindow(local.minuteOfDay, freeRule.window)
    ) {
      usedFreeBlock = true;
      continue;
    }

    const premium = tariffs.centralPremium;
    const centralNow =
      isCentral &&
      premium.days.includes(local.dayOfWeek) &&
      isInWindow(local.minuteOfDay, { start: premium.start, end: premium.end });
    const cents = centralNow ? tariffs.centralCentsPerBlock : tariffs.standardCentsPerBlock;
    if (centralNow) usedCentralRate = true;

    const isNight = local.minuteOfDay >= tariffs.night.start || local.minuteOfDay < tariffs.night.end;
    if (isNight) {
      hasNightBlocks = true;
      // Blocks after midnight belong to the night that started the previous evening.
      const nightOf = local.minuteOfDay < tariffs.night.end ? previousDate(local.date) : local.date;
      nightCents.set(nightOf, (nightCents.get(nightOf) ?? 0) + cents);
    } else {
      dayCents += cents;
    }
  }

  let nightTotal = 0;
  let capApplied = false;
  for (const cents of nightCents.values()) {
    if (carpark.nightParking && cents > tariffs.night.capCents) {
      nightTotal += tariffs.night.capCents;
      capApplied = true;
    } else {
      nightTotal += cents;
    }
  }

  const caveats: string[] = [];
  if (freeRule.kind === 'unknown') caveats.push(`Free-parking rule not recognised ("${freeRule.raw}")`);
  if (shortTerm.kind === 'unknown') caveats.push(`Short-term hours not recognised ("${shortTerm.raw}")`);
  if (hasNightBlocks && !carpark.nightParking) caveats.push('No night parking scheme here');

  const totalCents = dayCents + nightTotal;
  const basis: CostBasis =
    totalCents === 0 && usedFreeBlock
      ? 'free'
      : capApplied
        ? 'night'
        : usedCentralRate
          ? 'central'
          : 'standard';
  return { kind: 'priced', cents: totalCents, basis, caveats };
}

function previousDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
