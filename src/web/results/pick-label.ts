import { describeBackup, describePick } from '../../shared/domain/pick-reason';
import { isUsable, SORT_LABEL, spaceGroup, type Rankable, type SortKey } from '../../shared/domain/ranking';

/** What a card's label and reason depend on besides the carpark itself. */
export type PickContext = {
  index: number;
  sort: SortKey;
  checkSpace: boolean;
  /** Fresh figures would put another carpark first. */
  picksChanged: boolean;
  /** This is the searched place's own carpark. */
  atDestination: boolean;
  pinnedMoved: boolean;
};

const AT_DESTINATION = 'At your destination';

export const isBestChance = (row: Rankable, { index, sort, checkSpace, picksChanged }: PickContext) =>
  index === 0 && sort === 'best-value' && !picksChanged && spaceGroup(row, checkSpace) === 'doubt';

function rankLabel(row: Rankable, context: PickContext): string | null {
  const { index, sort, checkSpace, picksChanged } = context;
  const isBestValue = sort === 'best-value';
  if (index > 0) return isBestValue && isUsable(row) ? `Backup ${index}` : null;
  if (picksChanged) return 'Earlier pick';
  if (!isBestValue || !checkSpace) return SORT_LABEL[sort];
  return isBestChance(row, context) ? 'Best chance' : 'Top pick';
}

export function pickLabel(row: Rankable, context: PickContext): string | null {
  if (!context.atDestination) return rankLabel(row, context);
  // It is here because it is the destination's, not because it ranked here: never call it a pick.
  if (context.pinnedMoved || !isUsable(row)) return AT_DESTINATION;
  const label = rankLabel(row, context);
  return label ? `${label} · ${AT_DESTINATION}` : AT_DESTINATION;
}

export function pickReason(
  row: Rankable,
  first: Rankable,
  all: readonly Rankable[],
  { index, sort, checkSpace, picksChanged, atDestination, pinnedMoved }: PickContext,
): string | null {
  if (index > 0) return describeBackup(row, first, checkSpace);
  if (picksChanged) return null;
  if (!isUsable(row)) return describeBackup(row, row, checkSpace);
  // The other sorts say why in their label, such as "Closest".
  if (sort !== 'best-value' || (atDestination && pinnedMoved)) return null;
  return describePick(row, all, checkSpace);
}
