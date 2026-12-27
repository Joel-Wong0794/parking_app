import { formatMinuteOfDay, formatSgWhen, parseSgTimestamp } from '../../shared/domain/sg-time';
import { describeFreeParking, describeShortTermHours } from '../../shared/domain/hours';
import { describeBand } from '../../shared/domain/ura-rates';
import { formatAddress, formatPrice } from '../format';
import { NavigateLink } from '../navigation/NavigateLink';
import { LotsSparkline } from './LotsSparkline';
import styles from './Results.module.css';
import { describeCost, hasStaleCount } from './row-facts';
import type { ResultRow } from './useCarparkResults';

const BASIS_NOTE = {
  free: 'Free parking applies for this visit.',
  standard: 'Standard HDB rate.',
  central: 'Central-area rate applies for part of this visit.',
  night: 'Night parking cap applies.',
  ura: 'Estimated from the rates URA publishes for this carpark.',
  listed: 'Estimated from the rates listed on LTA OneMotoring.',
} as const;

const AGENCY_LABEL = { LTA: 'Mall or development', URA: 'URA public carpark' } as const;

type Props = {
  row: ResultRow;
  hours: number;
  /** Lots free at each 10-minute slot of the past 30 minutes, oldest first; null when not loaded. */
  history: (number | null)[] | null;
  /** Omitted where the card already floats over the map. */
  onShowOnMap?: (id: string) => void;
};

/** Everything known about a carpark: the Details of a list card and of a card over the map. */
export function CarparkDetails({ row, hours, history, onShowOnMap }: Props) {
  const now = new Date();
  const updated = row.lots ? parseSgTimestamp(row.lots.updatedAt) : null;
  const caveats = row.cost.kind === 'priced' ? row.cost.caveats : [];
  const { total } = row;
  // An old count says nothing about the last 30 minutes.
  const current = hasStaleCount(row) ? null : row.available;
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

  return (
    <>
      <dl>
        <Row
          term="Estimated cost"
          value={
            row.cost.kind === 'priced'
              ? `${formatPrice(row.cost.cents)} for ${hours}h`
              : describeCost(row, hours).note
          }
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
        <NavigateLink point={row} variant="other" />
        {onShowOnMap && (
          <button type="button" className="btn" onClick={() => onShowOnMap(row.id)}>
            Show on map
          </button>
        )}
      </div>
    </>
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
