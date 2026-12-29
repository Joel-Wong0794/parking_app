import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { distanceMeters, walkMinutes, type LatLng } from '../../shared/domain/geo';
import { describeTrend, type Trend } from '../../shared/domain/lot-trend';
import { formatSgWhen, parseSgTimestamp } from '../../shared/domain/sg-time';
import { freeShare } from '../../shared/domain/status';
import { carparkName, formatAgo, formatDistance } from '../format';
import { CloseIcon } from '../icons';
import { NavigateLink } from '../navigation/NavigateLink';
import { CarparkDetails } from './CarparkDetails';
import styles from './Results.module.css';
import { describeCost, hasStaleCount } from './row-facts';
import { StatusBadge } from './StatusBadge';
import type { ResultRow } from './useCarparkResults';
import { scrollBehavior, useDetails } from './useDetails';

type Props = {
  row: ResultRow;
  rank: number | null;
  /** The searched place's own carpark. */
  atDestination: boolean;
  /** Lots free at each 10-minute slot of the past 30 minutes, oldest first; null when not loaded. */
  history: (number | null)[] | null;
  /** False when the list states one shared price in its count line instead. */
  showPrice: boolean;
  hours: number;
  origin: LatLng | null;
  selected: boolean;
  onHover: (id: string | null) => void;
  /** Omitted where the card already floats over the map. */
  onShowOnMap?: (id: string) => void;
  /** Shows a close button in the header (the card floating over the map on phones). */
  onClose?: () => void;
  /** A click on the card, outside its links and buttons, selects the carpark on the map. */
  onSelect?: (id: string) => void;
};

export function ResultCard({
  row,
  rank,
  atDestination,
  history,
  showPrice,
  hours,
  origin,
  selected,
  onHover,
  onShowOnMap,
  onClose,
  onSelect,
}: Props) {
  const { cardRef, toggleProps, panelProps } = useDetails();
  const titleId = useId();
  const delta = useLotsChange(row.available);
  const updated = row.lots ? parseSgTimestamp(row.lots.updatedAt) : null;
  const now = new Date();
  const staleCount = hasStaleCount(row);
  const caveats = row.cost.kind === 'priced' ? row.cost.caveats : [];
  const cost = describeCost(row, hours);
  const total = row.lots?.total ?? null;
  // An old count says nothing about the last 30 minutes, so it gets no trend.
  const current = staleCount ? null : row.available;
  const trend = history ? describeTrend(history[0], current, total) : null;

  useEffect(() => {
    if (selected) cardRef.current?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
  }, [selected, cardRef]);

  // Clicks on the card's own controls, and the end of a text selection, are not a choice of carpark.
  const selectOnClick = (event: MouseEvent) => {
    if (!onSelect || (event.target as Element).closest('a, button, summary, input, select, textarea')) return;
    if (window.getSelection()?.toString()) return;
    onSelect(row.id);
  };

  return (
    // Pointer shortcut only: keyboard and screen reader users select with "Show on map" in Details.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <article
      ref={cardRef}
      className={styles.card}
      data-selected={selected || undefined}
      data-selectable={onSelect ? true : undefined}
      aria-labelledby={titleId}
      onMouseEnter={() => onHover(row.id)}
      onMouseLeave={() => onHover(null)}
      onClick={selectOnClick}
    >
      <header className={styles.cardHeader}>
        <h3 id={titleId} className={styles.cardTitle}>
          {rank !== null && <span className={styles.rank}>#{rank}</span>}
          {carparkName(row)}
        </h3>
        <StatusBadge status={row.status} />
        {onClose && (
          <button
            type="button"
            className={`btn btn-icon ${styles.close}`}
            aria-label="Close"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        )}
      </header>
      {atDestination && <p className={styles.destinationTag}>At your destination</p>}

      <div className={styles.metrics} data-columns={showPrice ? 3 : 2}>
        {showPrice && (
          <div>
            <p
              className={`${styles.big} tabular`}
              data-free={(row.cost.kind === 'priced' && row.cost.cents === 0) || undefined}
            >
              {cost.price}
            </p>
            <p className={styles.sub}>{cost.note}</p>
          </div>
        )}
        <div>
          <p className={`${styles.big} tabular`} data-stale={staleCount || undefined}>
            {row.lots ? row.lots.available : '—'}
            {delta !== null && !staleCount && (
              <span className={styles.delta} data-direction={delta > 0 ? 'up' : 'down'}>
                {delta > 0 ? '↑' : '↓'}
                {Math.abs(delta)}
              </span>
            )}
          </p>
          <p className={`${styles.sub} tabular`}>
            {row.status === 'no-live-count'
              ? 'Lots not published'
              : !row.lots
                ? 'Lots unavailable'
                : total !== null
                  ? `lots free / ${total}`
                  : 'lots free'}
          </p>
          {trend && <TrendLine trend={trend} />}
          {updated && (
            <p className={styles.sub}>
              {staleCount ? `Last counted ${formatSgWhen(updated, now)}` : formatAgo(updated, now)}
            </p>
          )}
        </div>
        <div>
          <p className={`${styles.big} tabular`}>{walkMinutes(row.distanceM)} min</p>
          <p className={styles.sub}>approx. walk</p>
          <p className={`${styles.sub} tabular`}>{formatDistance(row.distanceM)}</p>
        </div>
      </div>

      {row.lots && total !== null && total > 0 && (
        <div className={styles.bar} data-status={row.status} aria-hidden="true">
          <span
            // Fills with the free share, so a fuller bar always means more space.
            style={{ width: `${freeShare(row.lots) * 100}%` }}
          />
        </div>
      )}

      <ul className={styles.notes}>
        {row.source === 'hdb' && row.gantryHeight !== null && <li>Height limit {row.gantryHeight} m</li>}
        {origin && <li>{formatDistance(distanceMeters(origin, row))} from you</li>}
        {row.source === 'site' && row.note && <li>{row.note}</li>}
        {caveats.length > 0 && <li className={styles.caveat}>Check pricing in Details</li>}
      </ul>

      <div className={styles.actions}>
        <NavigateLink point={row} variant="main" />
        <button className="btn" {...toggleProps}>
          Details
        </button>
      </div>

      <div className={styles.details} {...panelProps}>
        <CarparkDetails row={row} hours={hours} history={history} onShowOnMap={onShowOnMap} />
      </div>
    </article>
  );
}

const TREND_ARROW = { up: '↑', down: '↓', steady: '→' } as const;

/** "↓ 12 in 30 min" under the lots count; amber with words when filling fast, never colour alone. */
function TrendLine({ trend }: { trend: Trend }) {
  const size = Math.abs(trend.change);
  const spoken =
    trend.direction === 'steady'
      ? 'Steady over the last 30 minutes'
      : `${size} ${trend.direction === 'down' ? 'fewer' : 'more'} lots free than 30 minutes ago${trend.fillingFast ? ', filling fast' : ''}`;
  return (
    <p
      className={`${styles.trend} tabular`}
      data-direction={trend.direction}
      data-fast={trend.fillingFast || undefined}
    >
      <span aria-hidden="true">
        {TREND_ARROW[trend.direction]} {trend.direction === 'steady' ? 'Steady for' : `${size} in`} 30 min
        {trend.fillingFast && ', filling fast'}
      </span>
      <span className="visually-hidden">{spoken}</span>
    </p>
  );
}

/** Shows ↑/↓ with the change for 10 seconds when lots free moves by 5 or more between refreshes. */
function useLotsChange(available: number | null): number | null {
  const previous = useRef(available);
  const [delta, setDelta] = useState<number | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = available;
    if (available === null || before === null || Math.abs(available - before) < 5) return;
    setDelta(available - before);
    const timer = setTimeout(() => setDelta(null), 10_000);
    return () => clearTimeout(timer);
  }, [available]);
  return delta;
}
