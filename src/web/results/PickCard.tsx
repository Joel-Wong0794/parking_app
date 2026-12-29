import { useId } from 'react';
import { walkMinutes } from '../../shared/domain/geo';
import { carparkName } from '../format';
import { NavigateLink } from '../navigation/NavigateLink';
import { CarparkDetails } from './CarparkDetails';
import styles from './Picks.module.css';
import { describeCost, hasStaleCount } from './row-facts';
import { StatusBadge } from './StatusBadge';
import type { ResultRow } from './useCarparkResults';
import { useDetails } from './useDetails';

type Props = {
  row: ResultRow;
  label: string | null;
  /** Shown under the label when even the first carpark may have no space. */
  warning: string | null;
  reason: string | null;
  hours: number;
  history: (number | null)[] | null;
};

/** One suggested carpark in the strip over the map: just enough to decide and go. */
export function PickCard({ row, label, warning, reason, hours, history }: Props) {
  const { cardRef, toggleProps, panelProps } = useDetails();
  const titleId = useId();
  const { price } = describeCost(row, hours);
  const caveat = row.cost.kind === 'priced' && row.cost.caveats.length > 0;
  return (
    <article ref={cardRef} className={styles.card} aria-labelledby={titleId}>
      <header className={styles.header}>
        {label && <p className={styles.label}>{label}</p>}
        <StatusBadge status={row.status} />
      </header>
      {warning && <p className={styles.warning}>{warning}</p>}
      <h3 id={titleId} className={styles.title}>
        {carparkName(row)}
      </h3>
      <ul className={`${styles.facts} tabular`}>
        <li>
          <strong>{price}</strong>
          {row.cost.kind === 'priced' && (caveat ? 'check Details' : `for ${hours}h`)}
        </li>
        <li data-stale={hasStaleCount(row) || undefined}>
          <strong>{row.lots ? row.lots.available : '—'}</strong>
          {row.lots ? 'lots free' : 'no lot count'}
        </li>
        <li>
          <strong>{walkMinutes(row.distanceM)} min</strong>
          walk
        </li>
      </ul>
      {reason && <p className={styles.reason}>{reason}</p>}
      <div className={styles.actions}>
        <NavigateLink point={row} variant="main" />
        <button className="btn" {...toggleProps}>
          Details
        </button>
      </div>
      <div className={styles.details} {...panelProps}>
        <CarparkDetails row={row} hours={hours} history={history} />
      </div>
    </article>
  );
}
