import styles from './Results.module.css';

const WIDTH = 140;
const HEIGHT = 36;
const PAD = 3;

/**
 * A small line of lots free over the past 30 minutes, oldest on the left, now on the right (dotted end).
 * The vertical range is the counts' own spread, but never less than a tenth of the carpark (or 10
 * lots), so a change of two lots in a big carpark does not look like a cliff. Decorative: the caller
 * states the numbers in text.
 */
export function LotsSparkline({ points, total }: { points: (number | null)[]; total: number | null }) {
  const known = points.flatMap((value, index) => (value === null ? [] : [{ value, index }]));
  if (known.length < 2) return null;
  const values = known.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = Math.max(high - low, total ? total * 0.1 : 10, 4);
  const bottom = (low + high) / 2 - span / 2;
  const x = (index: number) => PAD + (index / (points.length - 1)) * (WIDTH - 2 * PAD);
  const y = (value: number) => HEIGHT - PAD - ((value - bottom) / span) * (HEIGHT - 2 * PAD);
  const last = known.at(-1)!;
  return (
    <svg
      className={styles.sparkline}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      aria-hidden="true"
      focusable="false"
    >
      <polyline
        points={known.map((point) => `${x(point.index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ')}
      />
      <circle cx={x(last.index)} cy={y(last.value)} r={2.5} />
    </svg>
  );
}
