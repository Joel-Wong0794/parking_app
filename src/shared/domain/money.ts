/** 240 → "S$2.40"; 0 → "Free" (never "S$0.00"). */
export function formatPrice(cents: number): string {
  return cents === 0 ? 'Free' : `S$${(cents / 100).toFixed(2)}`;
}
