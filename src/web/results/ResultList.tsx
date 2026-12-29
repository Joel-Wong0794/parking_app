import type { ReactNode } from 'react';
import type { LatLng } from '../../shared/domain/geo';
import type { SortKey } from '../../shared/domain/ranking';
import { formatHours, formatPrice } from '../format';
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
  /** Why there is nothing to suggest, shown instead of the count; null when there is something. */
  message: ReactNode;
  /** "within 1 km" or "in this map area". */
  within: string;
  hours: number;
  sort: SortKey;
  origin: LatLng | null;
  selectedId: string | null;
  /** The searched place's own carpark. */
  pinnedId: string | null;
  /** True when it was moved up the list, so it has no rank of its own. */
  pinnedMoved: boolean;
  dimmed: boolean;
  onHover: (id: string | null) => void;
  onShowOnMap: (id: string) => void;
  onSelect: (id: string) => void;
};

export function ResultList(props: Props) {
  const { main, unavailable, hours, sort, origin, selectedId, dimmed } = props;
  const shared = sharedCents(main);
  const sharedPrice = shared === null ? null : shared === 0 ? 'all free' : `all ${formatPrice(shared)}`;

  // Unavailable cards always keep their price: it often explains why ("Not allowed").
  const card = (row: ResultRow, index: number | null) => (
    <li key={row.id}>
      <ResultCard
        row={row}
        atDestination={row.id === props.pinnedId}
        history={props.trends?.[row.id] ?? null}
        rank={
          sort === 'best-value' &&
          index !== null &&
          index < 3 &&
          !(props.pinnedMoved && row.id === props.pinnedId)
            ? index + 1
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
      {props.message ?? (
        <p className={styles.count}>
          {main.length} {main.length === 1 ? 'carpark' : 'carparks'} {props.within}
          {sharedPrice && (
            <>
              {' · '}
              <span className={styles.sharedPrice}>
                {sharedPrice} for {formatHours(hours)}
              </span>
            </>
          )}
        </p>
      )}

      {main.length > 0 && <ul className={styles.cards}>{main.map((row, index) => card(row, index))}</ul>}

      {unavailable.length > 0 && (
        <details className={styles.unavailable} open={main.length === 0}>
          <summary>Unavailable ({unavailable.length})</summary>
          <ul className={styles.cards}>{unavailable.map((row) => card(row, null))}</ul>
        </details>
      )}

      {main.length + unavailable.length > 0 && (
        <p className={styles.footnote}>Availability is a snapshot and can change quickly.</p>
      )}
    </div>
  );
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
