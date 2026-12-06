import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { distanceMeters, walkMinutes, type LatLng } from '../../shared/domain/geo';
import { describeFreeParking, describeShortTermHours } from '../../shared/domain/hours';
import { describeTrend, type Trend } from '../../shared/domain/lot-trend';
import { formatMinuteOfDay, formatSgWhen, parseSgTimestamp } from '../../shared/domain/sg-time';
import { freeShare } from '../../shared/domain/status';
import { describeBand } from '../../shared/domain/ura-rates';
import {
  carparkName,
  directionsUrl,
  formatAddress,
  formatAgo,
  formatDistance,
  formatPrice,
  wazeUrl,
} from '../format';
import { CloseIcon } from '../icons';
import { LotsSparkline } from './LotsSparkline';
import styles from './Results.module.css';
import { StatusBadge } from './StatusBadge';
import type { ResultRow } from './useCarparkResults';

type Props = {
  row: ResultRow;
  rank: number | null;
  /** The searched place's own carpark, shown first. */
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

const BASIS_NOTE = {
  free: 'Free parking applies for this visit.',
  standard: 'Standard HDB rate.',
  central: 'Central-area rate applies for part of this visit.',
  night: 'Night parking cap applies.',
  ura: 'Estimated from the rates URA publishes for this carpark.',
  listed: 'Estimated from the rates listed on LTA OneMotoring.',
} as const;

const AGENCY_LABEL = { LTA: 'Mall or development', URA: 'URA public carpark' } as const;

/** Big price text and the line under it. */
function describeCost(row: ResultRow, hours: number): { price: string; note: string } {
  const { cost } = row;
  if (cost.kind === 'priced') return { price: formatPrice(cost.cents), note: `Estimated · ${hours}h` };
  if (cost.kind === 'not-allowed') return { price: 'Not allowed', note: cost.reason };
  if (row.source === 'lta' && row.rates) return { price: 'See rates', note: 'Listed in Details' };
  return { price: 'Not listed', note: 'No published rate' };
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  const [open, setOpen] = useState(false);
  const articleRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const detailsId = `details-${row.id}`;
  const delta = useLotsChange(row.available);
  const updated = row.lots ? parseSgTimestamp(row.lots.updatedAt) : null;
  const now = new Date();
  // A count that exists but is too old to trust: getStatus already made it "unknown".
  const staleCount = row.lots !== null && row.lots.total !== 0 && row.status === 'unknown';
  const caveats = row.cost.kind === 'priced' ? row.cost.caveats : [];
  const cost = describeCost(row, hours);
  const total = row.lots?.total ?? null;
  // An old count says nothing about the last 30 minutes, so it gets no trend.
  const current = staleCount ? null : row.available;
  const trend = history ? describeTrend(history[0], current, total) : null;
  const recent = history && current !== null ? [...history, current] : null;
  const recentRow = recent && recent[0] !== null && (
    <div className={styles.row}>
      <dt>Last 30 min</dt>
      <dd className={styles.lastHour}>
        <LotsSparkline points={recent} total={total} />
        <span className="tabular">
          {recent[0]} → {current} lots free
        </span>
      </dd>
    </div>
  );

  // Escape closes Details and returns focus to its toggle (listener only while open).
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !articleRef.current?.contains(document.activeElement)) return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Opening Details reveals its first rows by scrolling only the results list, without moving focus.
  useEffect(() => {
    if (open)
      document
        .getElementById(detailsId)
        ?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [open, detailsId]);

  useEffect(() => {
    if (selected)
      articleRef.current?.scrollIntoView({
        block: 'nearest',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
  }, [selected]);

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
      ref={articleRef}
      className={styles.card}
      data-selected={selected || undefined}
      data-selectable={onSelect ? true : undefined}
      aria-labelledby={`title-${row.id}`}
      onMouseEnter={() => onHover(row.id)}
      onMouseLeave={() => onHover(null)}
      onClick={selectOnClick}
    >
      <header className={styles.cardHeader}>
        <h3 id={`title-${row.id}`} className={styles.cardTitle}>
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
            {!row.lots ? 'Lots unavailable' : total !== null ? `lots free / ${total}` : 'lots free'}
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
        {caveats.length > 0 && <li className={styles.caveat}>Check pricing in Details</li>}
      </ul>

      <div className={styles.actions}>
        <a className="btn btn-primary" href={directionsUrl(row)} target="_blank" rel="noopener noreferrer">
          Directions
        </a>
        <button
          ref={toggleRef}
          type="button"
          className="btn"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen((value) => !value)}
        >
          Details
        </button>
      </div>

      <div id={detailsId} className={styles.details} hidden={!open}>
        <dl>
          <Row
            term="Estimated cost"
            value={row.cost.kind === 'priced' ? `${formatPrice(row.cost.cents)} for ${hours}h` : cost.note}
          />
          {row.source === 'hdb' ? (
            <>
              <Row term="Address" value={formatAddress(row.address)} />
              <Row term="Carpark number" value={row.id} />
              <Row term="Type" value={formatAddress(row.type)} />
              <Row term="Parking system" value={formatAddress(row.system)} />
              <Row term="Short-term parking" value={describeShortTermHours(row.shortTerm)} />
              <Row term="Free parking" value={describeFreeParking(row.freeParking)} />
              <Row term="Night parking" value={row.nightParking ? 'Yes' : 'No'} />
              <Row
                term="Height limit"
                value={row.gantryHeight !== null ? `${row.gantryHeight} m` : 'Not recorded'}
              />
              <Row term="Total car lots" value={total !== null ? String(total) : 'Not available'} />
              {recentRow}
              <Row term="Decks" value={row.decks > 0 ? String(row.decks) : 'Not recorded'} />
              <Row term="Basement" value={row.basement ? 'Yes' : 'No'} />
            </>
          ) : (
            <>
              <Row term="Kind" value={AGENCY_LABEL[row.agency]} />
              {row.area && <Row term="Area" value={row.area} />}
              {recentRow}
              {row.uraRates
                ? row.uraRates.map((band) => (
                    <Row
                      key={`${band.start}-${band.end}-${describeBand(band)}`}
                      term={`${formatMinuteOfDay(band.start)}–${formatMinuteOfDay(band.end)}`}
                      value={describeBand(band)}
                    />
                  ))
                : row.rates && (
                    <>
                      <Row term="Weekdays" value={row.rates.weekday} />
                      {row.rates.weekdayEvening !== '-' && (
                        <Row term="Weekday evenings" value={row.rates.weekdayEvening} />
                      )}
                      <Row term="Saturdays" value={row.rates.saturday} />
                      <Row term="Sundays and holidays" value={row.rates.sunday} />
                    </>
                  )}
            </>
          )}
          <Row term="Lots updated" value={updated ? formatSgWhen(updated, now) : 'Not available'} />
        </dl>
        <div className={styles.pricing}>
          <p>
            {row.source === 'hdb'
              ? 'Price is an estimate based on standard HDB rates.'
              : row.uraRates
                ? 'Live lots from LTA DataMall. Rates from the URA Data Service.'
                : row.rates
                  ? 'Live lots from LTA DataMall. Rates as listed on LTA OneMotoring; carparks can change them without notice, so check the signs at the entrance.'
                  : 'Live lots from LTA DataMall. This carpark sets its own rates: check the signs at the entrance.'}
          </p>
          {row.source === 'lta' && !row.uraRates && row.rates && (
            <p>
              <a href={row.rates.pageUrl} target="_blank" rel="noopener noreferrer">
                See rates on OneMotoring
              </a>
            </p>
          )}
          {row.cost.kind === 'priced' && <p>{BASIS_NOTE[row.cost.basis]}</p>}
          {caveats.map((caveat) => (
            <p key={caveat} className={styles.caveat}>
              {caveat}
            </p>
          ))}
        </div>
        <div className={styles.actions}>
          <a className="btn" href={wazeUrl(row)} target="_blank" rel="noopener noreferrer">
            Open in Waze
          </a>
          {onShowOnMap && (
            <button type="button" className="btn" onClick={() => onShowOnMap(row.id)}>
              Show on map
            </button>
          )}
        </div>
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

function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className={styles.row}>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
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
