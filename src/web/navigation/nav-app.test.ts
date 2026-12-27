import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentNavApp, navUrl, otherNavApp, parseNavApp, rememberNavApp } from './nav-app';

afterEach(() => vi.unstubAllGlobals());

describe('navigation app', () => {
  it.each([
    [null, 'google'],
    ['bing', 'google'],
    ['google', 'google'],
    ['waze', 'waze'],
  ])('reads %s as %s', (stored, app) => {
    expect(parseNavApp(stored)).toBe(app);
  });

  it('links to each app with the carpark as the destination', () => {
    const point = { lat: 1.35, lng: 103.85 };
    expect(navUrl('google', point)).toBe('https://www.google.com/maps/dir/?api=1&destination=1.35,103.85');
    expect(navUrl('waze', point)).toBe('https://waze.com/ul?ll=1.35,103.85&navigate=yes');
  });

  it('offers the other app', () => {
    expect(otherNavApp('google')).toBe('waze');
    expect(otherNavApp('waze')).toBe('google');
  });

  it('remembers for this visit when storage is blocked', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(() => rememberNavApp('waze')).not.toThrow();
    expect(currentNavApp()).toBe('waze');
  });
});
