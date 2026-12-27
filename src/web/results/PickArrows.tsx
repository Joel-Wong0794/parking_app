import { useState } from 'react';
import { ChevronIcon } from '../icons';
import styles from './Picks.module.css';

type Props = {
  position: number;
  count: number;
  onMove: (position: number) => void;
  /** Read out after a move, since focus stays on the arrow. */
  describe: (position: number) => string;
};

/** Previous and next, so swiping is never the only way through the strip. */
export function PickArrows({ position, count, onMove, describe }: Props) {
  const [announcement, setAnnouncement] = useState('');
  // At the ends an arrow is aria-disabled, not disabled, which would drop keyboard focus.
  const move = (to: number) => {
    if (to < 0 || to >= count) return;
    onMove(to);
    setAnnouncement(describe(to));
  };
  return (
    <div className={styles.arrows} role="group" aria-label="Move between suggested carparks">
      <button
        type="button"
        className="btn btn-icon"
        aria-label="Previous carpark"
        aria-disabled={position === 0}
        onClick={() => move(position - 1)}
      >
        <ChevronIcon direction="left" />
      </button>
      <span className="tabular">{`${position + 1} of ${count}`}</span>
      <button
        type="button"
        className="btn btn-icon"
        aria-label="Next carpark"
        aria-disabled={position === count - 1}
        onClick={() => move(position + 1)}
      >
        <ChevronIcon direction="right" />
      </button>
      <span className="visually-hidden" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
