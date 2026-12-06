import type { LatLng } from '../../shared/domain/geo';
import type { SortKey } from '../../shared/domain/ranking';
import { formatHours, formatPrice, formatRadius } from '../format';
import { ResultCard } from './ResultCard';
import styles from './Results.module.css';
import { sharedCents } from './shared-cost';
import type { ResultRow } from './useCarparkResults';
import type { LotHistory } from './useCarparkTrends';

type Props = {
  main: ResultRow[];
  unavailable: ResultRow[];
  /** Lots free over the past 30 minutes by carpark id; null until loaded or when unavailable. */
  trends: LotHistory | null;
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
  /** The searched place's own carpark, first in `main`. */
  pinnedId: string | null;
  dimmed: boolean;
  onWiden: () => void;
  onHover: (id: string | null) => void;
  onShowOnMap: (id: string) => void;
  onSelect: (id: string) => void;
};

const WIDEST = 2000;

export function ResultList(props: Props) {
  const { main, unavailable, radius, inMapArea, hours, sort, origin, selectedId, dimmed, onWiden } = props;
  const within = inMapArea ? 'in this map area' : `within ${formatRadius(radius)}`;
  const canWiden = !inMapArea && radius < WIDEST;
  const total = main.length + unavailable.length;
  const allFull =
    main.length === 0 && unavailable.length > 0 && unavailable.every((row) => row.status === 'full');
  const shared = sharedCents(main);
  const sharedPrice = shared === null ? null : shared === 0 ? 'all free' : `all ${formatPrice(shared)}`;
  const widenLabel = `Widen search to ${formatRadius(WIDEST)}`;
  const widenButton = canWiden && (
    <button type="button" className="btn" onClick={onWiden}>
      {widenLabel}
    </button>
  );

  // Unavailable cards always keep their price: it often explains why ("Not allowed").
  // The pinned carpark is labelled instead of ranked, so ranks count only the alternatives after it.
  const offset = props.pinnedId !== null ? 1 : 0;
  const card = (row: ResultRow, index: number | null) => (
    <li key={row.id}>
      <ResultCard
        row={row}
        atDestination={row.id === props.pinnedId}
        history={props.trends?.[row.id] ?? null}
        rank={
          sort === 'best-value' && index !== null && index >= offset && index - offset < 3
            ? index - offset + 1
            : null
        }
        showPrice={index === null || shared === null}
        hours={hours}
        origin={origin}
        selected={row.id === selectedId}
        onHover={props.onHover}
        onShowOnMap={props.onShowOnMap}
        onSelect={props.onSelect}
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
            {sharedPrice && (
              <>
                {' · '}
                <span className={styles.sharedPrice}>
                  {sharedPrice} for {formatHours(hours)}
                </span>
              </>
            )}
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
