import { z } from 'zod';
import type { Lots } from '../../shared/domain/carpark.js';
import { toSgTimestamp } from '../../shared/domain/sg-time.js';
import { ProviderError } from './errors.js';

const AVAILABILITY_URL = 'https://api.data.gov.sg/v1/transport/carpark-availability';

// Field names verified against the live response on 1 Dec 2026. Counts arrive as strings.
export const availabilityResponseSchema = z.object({
  items: z
    .array(
      z.object({
        timestamp: z.string(),
        carpark_data: z.array(
          z.object({
            carpark_number: z.string(),
            update_datetime: z.string(),
            carpark_info: z.array(
              z.object({ total_lots: z.string(), lot_type: z.string(), lots_available: z.string() }),
            ),
          }),
        ),
      }),
    )
    .min(1),
});

/**
 * Keeps car lots (type "C") only. Carparks without a car entry are skipped. When a carpark number
 * appears twice (it happens), the most recently updated record wins.
 */
export function parseAvailability(data: z.infer<typeof availabilityResponseSchema>): Record<string, Lots> {
  const lots: Record<string, Lots> = {};
  for (const record of data.items[0]!.carpark_data) {
    const car = record.carpark_info.find((info) => info.lot_type === 'C');
    if (!car) continue;
    const available = Number.parseInt(car.lots_available, 10);
    const total = Number.parseInt(car.total_lots, 10);
    if (!Number.isFinite(available) || !Number.isFinite(total)) continue;
    const existing = lots[record.carpark_number];
    if (existing && existing.updatedAt >= record.update_datetime) continue;
    lots[record.carpark_number] = { available, total, updatedAt: record.update_datetime };
  }
  return lots;
}

/**
 * The latest snapshot, or with `at` the snapshot data.gov.sg held at that moment (its `date_time`
 * parameter takes Singapore local time, e.g. "2026-12-06T14:20:00").
 */
export async function fetchDataGovAvailability(apiKey?: string, at?: Date): Promise<Record<string, Lots>> {
  const url = at
    ? `${AVAILABILITY_URL}?date_time=${encodeURIComponent(toSgTimestamp(at))}`
    : AVAILABILITY_URL;
  const response = await fetch(url, {
    headers: apiKey ? { 'x-api-key': apiKey } : {},
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ProviderError(`data.gov.sg availability responded ${response.status}`);
  return parseAvailability(availabilityResponseSchema.parse(await response.json()));
}
