import { describe, expect, it } from 'vitest';
import { replayAsLive } from './fixtures.js';

describe('replayAsLive', () => {
  it('moves the newest count to now and keeps the gaps between counts', () => {
    const now = Date.parse('2026-12-02T10:00:00+08:00');
    const lots = {
      A: { available: 10, total: 50, updatedAt: '2026-12-01T18:00:00' },
      B: { available: 5, total: 20, updatedAt: '2026-12-01T16:30:00' },
    };
    expect(replayAsLive(lots, now)).toEqual({
      A: { available: 10, total: 50, updatedAt: '2026-12-02T10:00:00' },
      B: { available: 5, total: 20, updatedAt: '2026-12-02T08:30:00' },
    });
  });
});
