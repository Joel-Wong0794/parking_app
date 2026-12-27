import type { ReactNode } from 'react';
import type { LatLng } from '../../shared/domain/geo';
import type { SortKey } from '../../shared/domain/ranking';
import { carparkName } from '../format';
import { isBestChance, pickLabel, pickReason, type PickContext } from './pick-label';
import { PickArrows } from './PickArrows';
import { PickCard } from './PickCard';
import styles from './Picks.module.css';
import { PickStrip } from './PickStrip';
import { ResultCard } from './ResultCard';
import resultStyles from './Results.module.css';
import type { ResultRow, useCarparkResults } from './useCarparkResults';

/** The first carparks of the list, shown in the strip. */
export const PICK_COUNT = 3;

type Props = {
  results: ReturnType<typeof useCarparkResults>;
  selectedId: string | null;
  /** The user picked it, so it shows even when there is nothing to suggest. */
  isChosen: boolean;
  hours: number;
  sort: SortKey;
  origin: LatLng | null;
  /** Null closes the card. */
  onSelect: (id: string | null) => void;
  /** Data notices and the "Picks changed" button: always on top. */
  notices: ReactNode;
  /** Why there is nothing to suggest; null when there is something. */
  message: ReactNode;
};

const noHover = () => undefined;

/**
 * What floats over the lower part of the map on phones. It follows from the results and the selection
 * alone: a message, the strip of picks, another carpark's single card, or nothing after a tap on the map.
 * `controls` go in the row of map buttons above it.
 */
export function mapOverlay({ results, selectedId, isChosen, onSelect, notices, message, ...view }: Props): {
  overlay: ReactNode;
  controls: ReactNode;
} {
  const { ranked, trends, checkSpace, picksChanged } = results;
  const { hours, sort, origin } = view;
  const withNotices = (content: ReactNode) => (
    <div className={styles.overlay} onPointerDown={results.holdOrder}>
      {notices}
      {content}
    </div>
  );
  if (results.isLoading) {
    return {
      overlay: withNotices(
        <div className={resultStyles.skeleton}>
          <p className="visually-hidden">Loading carparks</p>
        </div>,
      ),
      controls: null,
    };
  }
  if (!ranked) return { overlay: withNotices(null), controls: null };

  const all = [...ranked.main, ...ranked.unavailable];
  const chosen = isChosen ? all.find((row) => row.id === selectedId) : undefined;
  if (message && !chosen) {
    return { overlay: withNotices(<div className={styles.message}>{message}</div>), controls: null };
  }
  const picks = ranked.main.slice(0, PICK_COUNT);
  // With nothing to suggest there is no strip, only the carpark the user picked.
  const position = message ? -1 : picks.findIndex((row) => row.id === selectedId);
  const other = position === -1 ? all.find((row) => row.id === selectedId) : undefined;

  if (position === -1) {
    return {
      overlay: withNotices(
        other && (
          <div className={styles.single} role="region" aria-label="Selected carpark">
            <ResultCard
              key={other.id}
              row={other}
              rank={null}
              atDestination={other.id === ranked.pinnedId}
              history={trends?.[other.id] ?? null}
              showPrice
              hours={hours}
              origin={origin}
              selected={false}
              onHover={noHover}
              onClose={() => onSelect(null)}
            />
          </div>
        ),
      ),
      controls: !message && (
        <button type="button" className={`btn ${styles.showPicks}`} onClick={() => onSelect(picks[0]!.id)}>
          Show picks
        </button>
      ),
    };
  }

  const contextOf = (row: ResultRow, index: number): PickContext => ({
    index,
    sort,
    checkSpace,
    picksChanged,
    atDestination: row.id === ranked.pinnedId,
    pinnedMoved: ranked.pinnedMoved,
  });
  const renderCard = (_: string, index: number) => {
    const row = picks[index]!;
    const context = contextOf(row, index);
    return (
      <PickCard
        row={row}
        label={pickLabel(row, context)}
        warning={isBestChance(row, context) ? 'No nearby carpark clearly has space' : null}
        reason={pickReason(row, picks[0]!, all, context)}
        hours={hours}
        history={trends?.[row.id] ?? null}
      />
    );
  };
  return {
    overlay: withNotices(
      <PickStrip
        key={results.orderKey}
        ids={picks.map((row) => row.id)}
        currentId={picks[position]!.id}
        onCurrent={onSelect}
        renderCard={renderCard}
      />,
    ),
    controls: picks.length > 1 && (
      <PickArrows
        position={position}
        count={picks.length}
        onMove={(to) => onSelect(picks[to]!.id)}
        describe={(to) => {
          const row = picks[to]!;
          return [pickLabel(row, contextOf(row, to)), carparkName(row)].filter(Boolean).join(', ');
        }}
      />
    ),
  };
}
