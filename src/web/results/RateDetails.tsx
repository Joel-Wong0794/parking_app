import { formatMinuteOfDay } from '../../shared/domain/sg-time';
import { describeBand } from '../../shared/domain/ura-rates';
import styles from './Results.module.css';
import type { ResultRow } from './useCarparkResults';

type NonHdbRow = Exclude<ResultRow, { source: 'hdb' }>;

/** One line of a card's Details. */
export function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className={styles.row}>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** The published rates of a carpark that sets its own prices, in the publisher's words. */
export function ListedRates({ row }: { row: NonHdbRow }) {
  if (row.source === 'lta' && row.uraRates) {
    return row.uraRates.map((band) => (
      <Row
        key={`${band.start}-${band.end}-${describeBand(band)}`}
        term={`${formatMinuteOfDay(band.start)}–${formatMinuteOfDay(band.end)}`}
        value={describeBand(band)}
      />
    ));
  }
  if (!row.rates) return null;
  return (
    <>
      <Row term="Weekdays" value={row.rates.weekday} />
      {row.rates.weekdayEvening !== '-' && <Row term="Weekday evenings" value={row.rates.weekdayEvening} />}
      <Row term="Saturdays" value={row.rates.saturday} />
      <Row term="Sundays and holidays" value={row.rates.sunday} />
    </>
  );
}

/** Where the price and the lot count come from, with a link to the listing. */
export function PricingNote({ row }: { row: ResultRow }) {
  if (row.source === 'hdb') return <p>Price is an estimate based on standard HDB rates.</p>;
  if (row.source === 'site') {
    return (
      <>
        <p>
          This carpark publishes no live lot count. Rates from {row.ratesFrom}, checked on {row.checkedOn};
          they can change without notice, so check the signs at the entrance.
        </p>
        <p>
          <a href={row.rates.pageUrl} target="_blank" rel="noopener noreferrer">
            See rates on the operator&apos;s page
          </a>
        </p>
      </>
    );
  }
  if (row.uraRates) {
    return (
      <p>
        {row.lots ? 'Live lots from LTA DataMall' : 'No live lot count'}. Rates from the URA Data Service.
      </p>
    );
  }
  if (!row.rates) {
    return (
      <p>Live lots from LTA DataMall. This carpark sets its own rates: check the signs at the entrance.</p>
    );
  }
  return (
    <>
      <p>
        Live lots from LTA DataMall. Rates as listed on LTA OneMotoring; carparks can change them without
        notice, so check the signs at the entrance.
      </p>
      <p>
        <a href={row.rates.pageUrl} target="_blank" rel="noopener noreferrer">
          See rates on OneMotoring
        </a>
      </p>
    </>
  );
}
