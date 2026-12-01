// Search radius options. Kept apart from api-schemas.ts so the web app can use them without
// pulling the zod validation library into the phone bundle.
export const RADIUS_OPTIONS = [500, 1000, 2000] as const;
export const DEFAULT_RADIUS = 1000;
export const MAX_RADIUS = 3000;
