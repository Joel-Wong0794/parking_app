import { describe, expect, it } from 'vitest';
import type { CostEstimate } from '../../shared/domain/pricing';
import { sharedCents } from './shared-cost';

const priced = (cents: number): { cost: CostEstimate } => ({
  cost: { kind: 'priced', cents, basis: 'standard', caveats: [] },
});
const notAllowed: { cost: CostEstimate } = { cost: { kind: 'not-allowed', reason: 'Season parking only' } };

describe('sharedCents', () => {
  it('is the price when every carpark costs the same', () => {
    expect(sharedCents([priced(240), priced(240), priced(240)])).toBe(240);
    expect(sharedCents([priced(0), priced(0)])).toBe(0);
  });

  it('is null when prices differ, so each card shows its own', () => {
    expect(sharedCents([priced(240), priced(480)])).toBeNull();
  });

  it('is null for a single carpark or an empty list', () => {
    expect(sharedCents([priced(240)])).toBeNull();
    expect(sharedCents([])).toBeNull();
  });

  it('is null when any carpark has no price', () => {
    expect(sharedCents([priced(240), notAllowed])).toBeNull();
  });
});
