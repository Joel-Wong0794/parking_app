import { walkMinutes } from './geo.js';
import { formatPrice } from './money.js';
import { isRunningOut, isUsable, mayBeFull, spaceGroup, type Rankable } from './ranking.js';

const walk = (row: Rankable) => walkMinutes(row.distanceM);
const centsOf = (row: Rankable) => (row.cost.kind === 'priced' ? row.cost.cents : null);
const lots = (count: number) => `${count} ${count === 1 ? 'lot' : 'lots'} free`;
const nearestOf = (rows: readonly Rankable[]) =>
  rows.reduce<Rankable | null>((best, row) => (!best || row.distanceM < best.distanceM ? row : best), null);

/** Why the nearest carpark is not the pick, when its space is the reason. */
function nearestProblem(pick: Rankable, all: readonly Rankable[]): string | null {
  const nearest = nearestOf(
    all.filter((row) => row !== pick && row.status !== 'unknown' && row.cost.kind !== 'not-allowed'),
  );
  if (!nearest || walk(nearest) >= walk(pick)) return null;
  if (nearest.status === 'full') return 'Nearest is full.';
  if (nearest.status === 'no-live-count') return 'Nearest has no live count.';
  if (nearest.status === 'almost-full') return `Nearest has only ${lots(nearest.available ?? 0)}.`;
  return isRunningOut(nearest) ? 'Nearest is running out.' : null;
}

/**
 * Why "Best value" put this carpark first, in one line, from the same numbers the ranking used.
 * `all` is every row found, including the pick and full carparks in the Unavailable group.
 */
export function describePick(pick: Rankable, all: readonly Rankable[], checkSpace: boolean): string {
  if (spaceGroup(pick, checkSpace) === 'doubt') {
    return isRunningOut(pick)
      ? 'Most lots free nearby, but running out.'
      : `Most lots free nearby, but only ${pick.available ?? 0} left.`;
  }
  if (spaceGroup(pick, checkSpace) === 'uncounted') return 'No live count, so it may be full.';
  const cents = centsOf(pick);
  if (cents === null) return checkSpace ? "Has space, but the price isn't known." : "The price isn't known.";
  const problem = checkSpace ? nearestProblem(pick, all) : null;
  if (problem) return problem;

  // The nearest may have no known price, so "nearest" and "cheapest" look at different carparks.
  const rivals = all.filter((row) => row === pick || (isUsable(row) && !mayBeFull(row, checkSpace)));
  const allPriced = rivals.every((row) => centsOf(row) !== null);
  const lowest = Math.min(...rivals.map((row) => centsOf(row) ?? Infinity));
  const withSpace = checkSpace ? ' with space' : '';
  if (cents <= lowest) {
    const further = walk(pick) - Math.min(...rivals.map(walk));
    if (further > 0) {
      return `Cheapest${allPriced ? '' : ' known price'}${withSpace}, ${further} min further than the nearest.`;
    }
    return allPriced
      ? `Nearest and cheapest${withSpace}.`
      : `Nearest${withSpace}, at the cheapest known price.`;
  }
  const cheapest = nearestOf(rivals.filter((row) => centsOf(row) === lowest))!;
  const closer = walk(cheapest) - walk(pick);
  return `${formatPrice(cents - lowest)} more than the cheapest${allPriced ? '' : ' known price'}, but ${closer > 0 ? `${closer} min closer` : 'closer'}.`;
}

/** How a backup compares with the first carpark, or why it can't be used right now. */
export function describeBackup(row: Rankable, first: Rankable, checkSpace: boolean): string {
  if (row.cost.kind === 'not-allowed') return row.cost.reason;
  if (row.status === 'full') return 'Full right now.';
  if (row.status === 'unknown') return 'No current lot count.';

  const comparison = compareWith(row, first);
  if (checkSpace && row.status === 'no-live-count') return `No live count. ${comparison}`;
  return checkSpace && isRunningOut(row) ? `Running out. ${comparison}` : comparison;
}

function compareWith(row: Rankable, first: Rankable): string {
  const further = walk(row) - walk(first);
  const walkText =
    further === 0 ? 'same walk' : `${Math.abs(further)} min ${further > 0 ? 'further' : 'closer'}`;
  const cents = centsOf(row);
  const firstCents = centsOf(first);
  if (cents === null) return `Price not known, ${walkText}.`;
  if (firstCents === null) return `${walkText.charAt(0).toUpperCase()}${walkText.slice(1)}.`;
  const more = cents - firstCents;
  if (more === 0) return further === 0 ? 'Same price and walk.' : `Same price, ${walkText}.`;
  return `${formatPrice(Math.abs(more))} ${more > 0 ? 'more' : 'less'}, ${walkText}.`;
}
