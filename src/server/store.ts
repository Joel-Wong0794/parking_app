import { Redis } from '@upstash/redis';
import type { Env } from './env.js';

/**
 * Shared key-value state. On Vercel, function instances share no memory, so anything that must survive
 * between requests (live-lots snapshot, refresh lock, OneMap token) goes through here.
 */
export type Store = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
  /** Sets the key only if it does not exist. Returns true if this call set it (used as a lock). */
  setIfAbsent(key: string, value: unknown, ttlSeconds: number): Promise<boolean>;
};

export function createStore(env: Env): Store {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (url && token) return createRedisStore(new Redis({ url, token }));
  if (process.env.VERCEL) {
    console.warn('No Upstash Redis configured: each function instance keeps its own state.');
  }
  return createMemoryStore();
}

function createRedisStore(redis: Redis): Store {
  return {
    get: (key) => redis.get(key),
    async set(key, value, ttlSeconds) {
      await (ttlSeconds ? redis.set(key, value, { ex: ttlSeconds }) : redis.set(key, value));
    },
    async setIfAbsent(key, value, ttlSeconds) {
      return (await redis.set(key, value, { nx: true, ex: ttlSeconds })) === 'OK';
    },
  };
}

/** For local development and tests: one process, no persistence. */
export function createMemoryStore(now: () => number = Date.now): Store {
  const entries = new Map<string, { value: unknown; expiresAt: number }>();
  const read = (key: string) => {
    const entry = entries.get(key);
    if (entry && entry.expiresAt <= now()) entries.delete(key);
    return entries.get(key);
  };
  return {
    async get<T>(key: string) {
      return (read(key)?.value as T | undefined) ?? null;
    },
    async set(key, value, ttlSeconds) {
      entries.set(key, { value, expiresAt: ttlSeconds ? now() + ttlSeconds * 1000 : Infinity });
    },
    async setIfAbsent(key, value, ttlSeconds) {
      if (read(key)) return false;
      entries.set(key, { value, expiresAt: now() + ttlSeconds * 1000 });
      return true;
    },
  };
}
