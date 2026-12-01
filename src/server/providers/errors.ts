/** An external service failed or returned something unexpected. Maps to HTTP 502. */
export class ProviderError extends Error {
  override name = 'ProviderError';
}

/** A feature needs credentials that are not set (e.g. OneMap). Maps to HTTP 503. */
export class NotConfiguredError extends Error {
  override name = 'NotConfiguredError';
}
