import { z } from 'zod';

const optional = z.preprocess((value) => (value === '' ? undefined : value), z.string().optional());

const envSchema = z.object({
  PROVIDER_MODE: z.enum(['live', 'fixture']).default('live'),
  ONEMAP_EMAIL: optional,
  ONEMAP_PASSWORD: optional,
  ONEMAP_ACCESS_TOKEN: optional,
  DATA_GOV_SG_API_KEY: optional,
  LTA_ACCOUNT_KEY: optional,
  UPSTASH_REDIS_REST_URL: optional,
  UPSTASH_REDIS_REST_TOKEN: optional,
  // Names used by some Vercel Marketplace Upstash integrations.
  KV_REST_API_URL: optional,
  KV_REST_API_TOKEN: optional,
  API_PORT: z.coerce.number().int().default(8787),
});

export type Env = z.infer<typeof envSchema>;

/** Reads and validates environment variables once at startup. Fails fast on bad values. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  return envSchema.parse(source);
}
