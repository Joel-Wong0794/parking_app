import { useCallback, useState } from 'react';
import { isInSingapore, type LatLng } from '../../shared/domain/geo';

export type GeoFix = LatLng & { accuracy: number };

const ERROR_COPY: Record<number, string> = {
  1: 'Location access is off. Allow it in your browser settings, or search for an address.',
  2: "Can't get your position right now. Search for an address instead.",
  3: 'Locating took too long. Try again or search for an address.',
};
const OUTSIDE_SINGAPORE = 'Your location is outside Singapore. Search for an address instead.';

/**
 * Asks for the device position only when the user taps "Use my location" (never on load).
 * The position is kept in memory only.
 */
export function useGeolocation() {
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(
    () =>
      new Promise<GeoFix | null>((resolve) => {
        setLocating(true);
        setError(null);
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            setLocating(false);
            const fix = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
            if (!isInSingapore(fix)) {
              setError(OUTSIDE_SINGAPORE);
              resolve(null);
              return;
            }
            resolve(fix);
          },
          (failure) => {
            setLocating(false);
            setError(ERROR_COPY[failure.code] ?? ERROR_COPY[2]!);
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
        );
      }),
    [],
  );

  const clearError = useCallback(() => setError(null), []);

  return { supported, locating, error, locate, clearError };
}
