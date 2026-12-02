import type { LatLng } from '../../shared/domain/geo';
import type { SortKey } from '../../shared/domain/ranking';
import { formatRadius } from '../format';
import { ResultCard } from './ResultCard';
import styles from './Results.module.css';
import type { ResultRow } from './useCarparkResults';

type Props = {
  main: ResultRow[];
  unavailable: ResultRow[];
  /** Carparks hidden by "Free parking only" or "Night parking only". */
  filteredOut: number;
  freeOnly: boolean;
  nightOnly: boolean;
  onClearFilters: () => void;
  radius: number;
  /** Results come from a map area the user chose, not from the radius around the destination. */
  inMapArea: boolean;
  hours: number;
  sort: SortKey;
  origin: LatLng | null;
  selectedId: string | null;
  dimmed: boolean;
  onWiden: () => void;
  onHover: (id: string | null) => void;
  onShowOnMap: (id: string) => void;
};

const WIDEST = 2000;

export function ResultList(props: Props) {
  const { main, unavailable, radius, inMapArea, hours, sort, origin, selectedId, dimmed, onWiden } = props;
  const within = inMapArea ? 'in this map area' : `within ${formatRadius(radius)}`;
  const canWiden = !inMapArea && radius < WIDEST;
  const total = main.length + unavailable.length;
  const allFull =
    main.length === 0 && unavailable.length > 0 && unavailable.every((row) => row.status === 'full');
  const widenLabel = `Widen search to ${formatRadius(WIDEST)}`;
  const widenButton = canWiden && (
    <button type="button" className="btn" onClick={onWiden}>
      {widenLabel}
    </button>
  );

  const card = (row: ResultRow, index: number | null) => (
    <li key={row.id}>
      <ResultCard
        row={row}
        rank={sort === 'best-value' && index !== null && index < 3 ? index + 1 : null}
        hours={hours}
        origin={origin}
        selected={row.id === selectedId}
        onHover={props.onHover}
        onShowOnMap={props.onShowOnMap}
      />
    </li>
  );

  return (
    <div className={styles.list} data-dimmed={dimmed || undefined}>
      {total === 0 ? (
        props.filteredOut > 0 ? (
          <div className={styles.empty}>
            <p>
              No {filteredNoun(props.freeOnly, props.nightOnly)} {within} for this visit.
            </p>
            <div className={styles.emptyActions}>
              <button type="button" className="btn btn-primary" onClick={props.onClearFilters}>
                Show all {props.filteredOut} {props.filteredOut === 1 ? 'carpark' : 'carparks'}
              </button>
              {widenButton}
            </div>
          </div>
        ) : (
          <div className={styles.empty}>
            <p>No carparks found {within}.</p>
            {widenButton}
          </div>
        )
      ) : (
        !allFull && (
          <p className={styles.count}>
            {main.length} {main.length === 1 ? 'carpark' : 'carparks'} {within}
          </p>
        )
      )}

      {allFull && (
        <div className={styles.empty}>
          <p>Every carpark {within} is full right now.</p>
          {widenButton}
        </div>
      )}

      {main.length > 0 && <ul className={styles.cards}>{main.map((row, index) => card(row, index))}</ul>}

      {unavailable.length > 0 && (
        <details className={styles.unavailable} open={allFull}>
          <summary>Unavailable ({unavailable.length})</summary>
          <ul className={styles.cards}>{unavailable.map((row) => card(row, null))}</ul>
        </details>
      )}

      {total > 0 && <p className={styles.footnote}>Availability is a snapshot and can change quickly.</p>}
    </div>
  );
}

/** What the active filters were looking for, e.g. "free carparks with night parking". */
function filteredNoun(freeOnly: boolean, nightOnly: boolean): string {
  if (freeOnly && nightOnly) return 'free carparks with night parking';
  return freeOnly ? 'free carparks' : 'carparks with night parking';
}

export function ResultSkeletons() {
  return (
    <div className={styles.cards} aria-hidden="true">
      {[0, 1, 2].map((key) => (
        <div key={key} className={styles.skeleton} />
      ))}
    </div>
  );
}
