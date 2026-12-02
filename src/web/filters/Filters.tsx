import { useId, useRef } from 'react';
import { RADIUS_OPTIONS } from '../../shared/search-options';
import { SORT_KEYS, SORT_LABEL, type SortKey } from '../../shared/domain/ranking';
import { formatSgClock, fromSgLocalInput, toSgLocalInput } from '../../shared/domain/sg-time';
import { formatHours, formatRadius } from '../format';
import { SlidersIcon } from '../icons';
import { MAX_HOURS, type SearchState } from '../useSearchState';
import { PRESET_HOURS } from './DurationPicker';
import styles from './Filters.module.css';

type Props = { state: SearchState; onChange: (changes: Partial<SearchState>) => void };

function summarise(state: SearchState): string {
  const start = state.start ? fromSgLocalInput(state.start) : null;
  return [
    // Preset durations show in the picker beside this button; only a custom one needs repeating.
    !PRESET_HOURS.includes(state.hours) && formatHours(state.hours),
    start && `from ${formatSgClock(start)}`,
    formatRadius(state.radius),
    SORT_LABEL[state.sort],
    state.freeOnly && 'Free only',
    state.nightOnly && 'Night parking',
    !state.hideFull && 'Showing full',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Collapsed filter summary that opens a bottom sheet. Every change applies immediately. */
export function Filters({ state, onChange }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();

  return (
    <>
      <button
        type="button"
        className={styles.chip}
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <SlidersIcon />
        <span className={styles.chipLabel}>Filters</span>
        <span className={styles.summary}>{summarise(state)}</span>
      </button>

      <dialog ref={dialogRef} className={styles.sheet} aria-labelledby={`${id}-title`}>
        <form method="dialog" className={styles.form}>
          <h2 id={`${id}-title`} className={styles.title}>
            Filters
          </h2>

          <div className={styles.group}>
            <label htmlFor={`${id}-hours`} className={styles.legend}>
              Parking time (hours, up to {MAX_HOURS})
            </label>
            <p id={`${id}-hours-hint`} className={styles.hint}>
              1h to 4h are also beside Filters. Use this for longer or half-hour stays.
            </p>
            <input
              id={`${id}-hours`}
              className={styles.number}
              aria-describedby={`${id}-hours-hint`}
              type="number"
              inputMode="decimal"
              min={0.5}
              max={MAX_HOURS}
              step={0.5}
              value={state.hours}
              onChange={(event) => {
                const hours = Number(event.target.value);
                if (hours >= 0.5 && hours <= MAX_HOURS) onChange({ hours });
              }}
            />
          </div>

          <fieldset className={styles.group}>
            <legend>Start</legend>
            <div className={styles.segments}>
              <label className={styles.segment}>
                <input
                  type="radio"
                  name="start"
                  checked={!state.start}
                  onChange={() => onChange({ start: null })}
                />
                <span>Now</span>
              </label>
              <label className={styles.segment}>
                <input
                  type="radio"
                  name="start"
                  checked={state.start !== null}
                  onChange={() => onChange({ start: toSgLocalInput(new Date(Date.now() + 60 * 60_000)) })}
                />
                <span>Later</span>
              </label>
            </div>
            {state.start !== null && (
              <label className={styles.inline}>
                Date and time (Singapore)
                <input
                  type="datetime-local"
                  value={state.start}
                  onChange={(event) => {
                    if (fromSgLocalInput(event.target.value)) onChange({ start: event.target.value });
                  }}
                />
              </label>
            )}
          </fieldset>

          <label className={styles.group}>
            <span className={styles.legend}>Sort</span>
            <select
              value={state.sort}
              onChange={(event) => onChange({ sort: event.target.value as SortKey })}
            >
              {SORT_KEYS.map((key) => (
                <option key={key} value={key}>
                  {SORT_LABEL[key]}
                </option>
              ))}
            </select>
          </label>

          <fieldset className={styles.group}>
            <legend>Radius</legend>
            <div className={styles.segments}>
              {RADIUS_OPTIONS.map((radius) => (
                <label key={radius} className={styles.segment}>
                  <input
                    type="radio"
                    name="radius"
                    checked={state.radius === radius}
                    onChange={() => onChange({ radius })}
                  />
                  <span>{formatRadius(radius)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.group}>
            <legend>Show</legend>
            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={state.hideFull}
                onChange={(event) => onChange({ hideFull: event.target.checked })}
              />
              Hide full
            </label>
            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={state.freeOnly}
                onChange={(event) => onChange({ freeOnly: event.target.checked })}
              />
              Free parking only
            </label>
            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={state.nightOnly}
                onChange={(event) => onChange({ nightOnly: event.target.checked })}
              />
              Night parking
            </label>
          </fieldset>

          <button type="submit" className="btn btn-primary">
            Done
          </button>
        </form>
      </dialog>
    </>
  );
}
