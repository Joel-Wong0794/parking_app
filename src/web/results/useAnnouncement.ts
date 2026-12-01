import { useEffect, useRef, useState } from 'react';

const MIN_GAP_MS = 60_000;

/** Text for a polite live region: "Results updated" after a refresh, at most once a minute. */
export function useAnnouncement(dataUpdatedAt: number): string {
  const [message, setMessage] = useState('');
  const lastAnnounced = useRef<number | null>(null);

  useEffect(() => {
    if (!dataUpdatedAt) return;
    if (lastAnnounced.current === null) {
      lastAnnounced.current = dataUpdatedAt; // The first load is not an "update".
      return;
    }
    if (dataUpdatedAt - lastAnnounced.current < MIN_GAP_MS) return;
    lastAnnounced.current = dataUpdatedAt;
    setMessage('Results updated');
    const timer = setTimeout(() => setMessage(''), 5_000);
    return () => clearTimeout(timer);
  }, [dataUpdatedAt]);

  return message;
}
