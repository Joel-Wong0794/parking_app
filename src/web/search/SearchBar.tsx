import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { Place } from '../../shared/api-schemas';
import { fetchPlaces } from '../api';
import { CrosshairIcon, PinIcon } from '../icons';
import styles from './SearchBar.module.css';

type Props = {
  /** Label of the current destination. Remount the component (key) to reset the text when it changes. */
  initialText: string;
  usingLocation: boolean;
  locationSupported: boolean;
  locating: boolean;
  onSelectPlace: (place: Place) => void;
  onUseLocation: () => void;
};

const DEBOUNCE_MS = 300;
const MIN_QUERY = 2;

/** Address search following the ARIA combobox pattern, plus "Use my location". */
export function SearchBar({
  initialText,
  usingLocation,
  locationSupported,
  locating,
  onSelectPlace,
  onUseLocation,
}: Props) {
  const [text, setText] = useState(initialText);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const query = useDebounced(text.trim(), DEBOUNCE_MS);
  const id = useId();
  const listboxId = `${id}-listbox`;
  const messageId = `${id}-message`;

  const suggestions = useQuery({
    queryKey: ['places', query.toLowerCase()],
    queryFn: ({ signal }) => fetchPlaces(query, signal),
    enabled: open && query.length >= MIN_QUERY && query !== initialText,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
  });
  const results = suggestions.data?.results ?? [];
  const expanded = open && results.length > 0;

  function choose(place: Place) {
    setText(place.label);
    setOpen(false);
    setActiveIndex(-1);
    onSelectPlace(place);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && results.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === 'ArrowUp' && results.length > 0) {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
    } else if (event.key === 'Enter' && expanded) {
      event.preventDefault();
      const place = results[Math.max(activeIndex, 0)];
      if (place) choose(place);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  const message =
    suggestions.error?.message ??
    (open && suggestions.isSuccess && results.length === 0 ? 'No places found.' : null);

  return (
    <div className={styles.search}>
      <div className={styles.field}>
        {usingLocation && text === initialText && (
          <span className={styles.locationMark}>
            <PinIcon />
          </span>
        )}
        <input
          className={styles.input}
          type="search"
          role="combobox"
          aria-label="Search address, building or postal code"
          aria-expanded={expanded}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
          aria-describedby={message ? messageId : undefined}
          placeholder="Search address, building or postal code"
          autoComplete="off"
          enterKeyHint="search"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Suggestions"
          className={styles.listbox}
          hidden={!expanded}
          // Keep focus in the input while choosing with a pointer.
          onMouseDown={(event) => event.preventDefault()}
        >
          {results.map((place, index) => (
            // Keyboard selection is handled on the input (combobox pattern); options stay unfocusable.
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={`${place.label}-${place.lat}-${place.lng}`}
              id={`${id}-option-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              className={styles.option}
              onClick={() => choose(place)}
            >
              <span>{place.label}</span>
              <span className={styles.optionAddress}>
                {place.address}
                {place.postal ? ` · ${place.postal}` : ''}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {locationSupported && (
        <button
          type="button"
          className={`btn ${styles.locate}`}
          onClick={onUseLocation}
          disabled={locating}
          aria-label={locating ? 'Locating' : 'Use my location'}
        >
          <CrosshairIcon />
          <span className={styles.locateText}>{locating ? 'Locating...' : 'Use my location'}</span>
        </button>
      )}
      {message && (
        <p id={messageId} className={styles.message} role="status">
          {message}
        </p>
      )}
    </div>
  );
}

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
