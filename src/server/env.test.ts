import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

describe('loadEnv', () => {
  it('defaults to live mode on port 8787 with nothing set', () => {
    expect(loadEnv({})).toEqual({ PROVIDER_MODE: 'live', API_PORT: 8787 });
  });

  it('treats empty strings (as Vercel stores blank variables) as unset', () => {
    const env = loadEnv({ ONEMAP_ACCESS_TOKEN: '', UPSTASH_REDIS_REST_URL: '' });
    expect(env.ONEMAP_ACCESS_TOKEN).toBeUndefined();
    expect(env.UPSTASH_REDIS_REST_URL).toBeUndefined();
  });

  it('fails fast on an unknown provider mode or a non-numeric port', () => {
    expect(() => loadEnv({ PROVIDER_MODE: 'mock' })).toThrow();
    expect(() => loadEnv({ API_PORT: 'eighty' })).toThrow();
  });
});
