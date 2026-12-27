import { useSyncExternalStore } from 'react';
import type { LatLng } from '../../shared/domain/geo';
import { directionsUrl, wazeUrl } from '../format';

export type NavApp = 'google' | 'waze';

export const NAV_LABEL: Record<NavApp, string> = { google: 'Google Maps', waze: 'Waze' };

const STORAGE_KEY = 'parkwise.nav';

export const parseNavApp = (value: string | null): NavApp => (value === 'waze' ? 'waze' : 'google');

export const otherNavApp = (app: NavApp): NavApp => (app === 'google' ? 'waze' : 'google');

export const navUrl = (app: NavApp, point: LatLng): string =>
  app === 'waze' ? wazeUrl(point) : directionsUrl(point);

// Kept in memory, so every card changes together and a blocked storage still works for this visit.
let current: NavApp | null = null;
const listeners = new Set<() => void>();

export function currentNavApp(): NavApp {
  if (current === null) {
    try {
      current = parseNavApp(localStorage.getItem(STORAGE_KEY));
    } catch {
      current = 'google';
    }
  }
  return current;
}

/** Makes the app the user just opened the main button. Only its name is stored, never a location. */
export function rememberNavApp(app: NavApp): void {
  current = app;
  try {
    localStorage.setItem(STORAGE_KEY, app);
  } catch {
    // Private mode or storage disabled: the choice still works for this visit.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useNavApp = (): NavApp => useSyncExternalStore(subscribe, currentNavApp);
