import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchAddressLabel, fetchCarparks, fetchPlaces } from './api';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.restoreAllMocks());

describe('web API client', () => {
  it('rounds positions to 4 decimals before they leave the device', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ carparks: [] }));
    await fetchCarparks({ lat: 1.369312345, lng: 103.848456789 }, 1000);
    await fetchAddressLabel({ lat: 1.369312345, lng: 103.848456789 });
    const urls = fetchSpy.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toBe('/api/carparks?lat=1.3693&lng=103.8485&radius=1000');
    expect(urls[1]).toBe('/api/reverse?lat=1.3693&lng=103.8485');
  });

  it('normalises place queries so the CDN cache is shared', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [] }));
    await fetchPlaces('  Ang Mo KIO ');
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe('/api/geocode?q=ang+mo+kio');
  });

  it("shows the server's error message when it sends one", async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({ error: 'Address search is not set up yet.' }, 503),
    );
    const error = await fetchPlaces('bishan').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: 'Address search is not set up yet.', status: 503 });
  });

  it('falls back to a generic message for non-JSON error pages (e.g. a CDN 502 page)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<html>Bad gateway</html>', { status: 502 }),
    );
    await expect(fetchPlaces('bishan')).rejects.toMatchObject({
      message: 'Something went wrong. Try again.',
      status: 502,
    });
  });

  it('explains a network failure as a connection problem', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchPlaces('bishan')).rejects.toMatchObject({
      status: 0,
      message: expect.stringMatching(/connection/),
    });
  });

  it('passes an abort through untouched so cancelled queries are not shown as errors', async () => {
    const controller = new AbortController();
    controller.abort();
    const abortError = new DOMException('Aborted', 'AbortError');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(abortError);
    await expect(fetchPlaces('bishan', controller.signal)).rejects.toBe(abortError);
  });
});
