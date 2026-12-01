export type Status = 'plenty' | 'limited' | 'almost-full' | 'full' | 'unknown';

export const STATUS_LABEL: Record<Status, string> = {
  plenty: 'Plenty',
  limited: 'Limited',
  'almost-full': 'Almost full',
  full: 'Full',
  unknown: 'Unknown',
};

/** Availability status from car lots. A total of 0 means "no data", not "full". */
export function getStatus(lots: { available: number; total: number } | null): Status {
  if (!lots || lots.total <= 0) return 'unknown';
  const { available, total } = lots;
  if (available <= 0) return 'full';
  if (available < 5 || available / total < 0.05) return 'almost-full';
  if (available >= 20 && available / total >= 0.2) return 'plenty';
  return 'limited';
}
