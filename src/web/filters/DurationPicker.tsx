import { formatHours } from '../format';
import styles from './Filters.module.css';

export const PRESET_HOURS = [1, 2, 3, 4];

type Props = { hours: number; onChange: (hours: number) => void };

/**
 * Parking time, always in view: it changes every price, so it sits beside Filters rather than in the
 * sheet. Longer or half-hour stays are set in the sheet; then no preset is selected.
 */
export function DurationPicker({ hours, onChange }: Props) {
  return (
    <fieldset className={styles.duration}>
      <legend className="visually-hidden">Parking time</legend>
      {PRESET_HOURS.map((preset) => (
        <label key={preset} className={styles.segment}>
          <input
            type="radio"
            name="quick-duration"
            checked={hours === preset}
            onChange={() => onChange(preset)}
          />
          <span>{formatHours(preset)}</span>
        </label>
      ))}
    </fieldset>
  );
}
