import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Picks.module.css';
import { scrollBehavior } from './useDetails';

/** A pause this long means the strip has stopped moving. */
const SETTLED_MS = 120;

type Props = {
  ids: string[];
  currentId: string;
  /** The user scrolled another card into view. */
  onCurrent: (id: string) => void;
  renderCard: (id: string, index: number) => ReactNode;
};

/** Where the list must be scrolled to show each card; the last ones may share the furthest position. */
const stopsOf = (list: HTMLElement) =>
  [...list.children].map((card) =>
    Math.min((card as HTMLElement).offsetLeft, list.scrollWidth - list.clientWidth),
  );

/**
 * A row of cards that scrolls sideways with the browser's own snapping. It reports the card in view only
 * once scrolling stops, so moving from the first card to the third never selects the second.
 */
export function PickStrip({ ids, currentId, onCurrent, renderCard }: Props) {
  const listRef = useRef<HTMLUListElement>(null);
  const reported = useRef<string | null>(null);
  const isFirstRender = useRef(true);
  const position = ids.indexOf(currentId);

  // Follow a choice made elsewhere (a pin or an arrow), but never the user's own scrolling.
  useEffect(() => {
    const list = listRef.current;
    const left = list && stopsOf(list)[position];
    const behavior = isFirstRender.current ? 'auto' : scrollBehavior();
    isFirstRender.current = false;
    if (reported.current === currentId) return;
    reported.current = null;
    if (left !== undefined && left !== null) list?.scrollTo({ left, behavior });
  }, [currentId, position]);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const reportWhenSettled = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const list = listRef.current;
      if (!list) return;
      const distances = stopsOf(list).map((stop) => Math.abs(stop - list.scrollLeft));
      const nearest = distances.indexOf(Math.min(...distances));
      const id = ids[nearest];
      if (!id || id === currentId || distances[nearest] === distances[position]) return;
      reported.current = id;
      onCurrent(id);
    }, SETTLED_MS);
  };

  return (
    <section className={styles.strip} aria-label="Suggested carparks">
      <ul ref={listRef} className={styles.cards} onScroll={reportWhenSettled}>
        {ids.map((id, index) => (
          <li key={id}>{renderCard(id, index)}</li>
        ))}
      </ul>
    </section>
  );
}
