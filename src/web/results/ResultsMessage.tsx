import { formatSgWhen } from '../../shared/domain/sg-time';
import { formatRadius } from '../format';
import styles from './Results.module.css';
import type { ResultsProblem } from './results-problem';

export const WIDEST_RADIUS = 2000;

type MessageProps = {
  problem: ResultsProblem;
  /** "within 1 km" or "in this map area". */
  within: string;
  /** Carparks hidden by "Free parking only" or "Night parking only". */
  filteredOut: number;
  freeOnly: boolean;
  nightOnly: boolean;
  onClearFilters: () => void;
  /** Omitted when the search can't be widened. */
  onWiden?: () => void;
};

/** Says why there is nothing to suggest, and what to do next. Shown in the list and over the map. */
export function ResultsMessage({ problem, within, filteredOut, onWiden, ...props }: MessageProps) {
  const text = {
    filtered: `No ${filteredNoun(props.freeOnly, props.nightOnly)} ${within} for this visit.`,
    none: `No carparks found ${within}.`,
    full: `Every carpark ${within} is full right now.`,
    'no-space': `No carpark ${within} is known to have space right now.`,
  }[problem];
  return (
    <div className={styles.empty}>
      <p>{text}</p>
      <div className={styles.emptyActions}>
        {problem === 'filtered' && (
          <button type="button" className="btn btn-primary" onClick={props.onClearFilters}>
            Show all {filteredOut} {filteredOut === 1 ? 'carpark' : 'carparks'}
          </button>
        )}
        {onWiden && (
          <button type="button" className="btn" onClick={onWiden}>
            Widen search to {formatRadius(WIDEST_RADIUS)}
          </button>
        )}
      </div>
    </div>
  );
}

/** What the active filters were looking for, e.g. "free carparks with night parking". */
function filteredNoun(freeOnly: boolean, nightOnly: boolean): string {
  if (freeOnly && nightOnly) return 'free carparks with night parking';
  return freeOnly ? 'free carparks' : 'carparks with night parking';
}

type NoticesProps = {
  error: boolean;
  /** When the figures were fetched, if live data is delayed. */
  delayedSince: Date | null;
  /** The results on screen belong to an earlier search. */
  olderQuery: boolean;
  onRetry: () => void;
};

/** Problems with the data itself. Shown in the list and over the map. */
export function DataNotices({ error, delayedSince, olderQuery, onRetry }: NoticesProps) {
  return (
    <>
      {delayedSince && (
        <p className={styles.banner} data-tone="warn" role="status">
          Live data is delayed. Showing figures from {formatSgWhen(delayedSince, new Date())}.
        </p>
      )}
      {error && (
        <div className={styles.banner} data-tone="error" role="alert">
          <p>
            Can't load availability. Try again.
            {olderQuery &&
              ' Showing the last successful results, which may not match your latest search or filters.'}
          </p>
          <button type="button" className="btn" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}
    </>
  );
}
