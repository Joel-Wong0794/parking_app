import { describe, expect, it } from 'vitest';
import type { Rankable, Ranked } from '../../shared/domain/ranking';
import { resultsProblem } from './results-problem';

const row = (status: Rankable['status']): Rankable => ({
  distanceM: 100,
  status,
  available: 10,
  total: null,
  lotsBefore: null,
  cost: { kind: 'unlisted' },
  nightParking: false,
});
const ranked = (main: Rankable[], unavailable: Rankable[], filteredOut = 0): Ranked<Rankable> => ({
  main,
  unavailable,
  filteredOut,
  pinnedId: null,
  pinnedMoved: false,
});

describe('resultsProblem', () => {
  it.each([
    ['a usable carpark', ranked([row('limited')], [row('full')]), null],
    ['nothing found', ranked([], []), 'none'],
    ['everything filtered out', ranked([], [], 3), 'filtered'],
    ['every carpark full', ranked([], [row('full')]), 'full'],
    ['every carpark full with "Hide full" off', ranked([row('full')], []), 'full'],
    ['full or unknown only', ranked([row('full')], [row('unknown')]), 'no-space'],
  ])('%s', (_, results, problem) => {
    expect(resultsProblem(results)).toBe(problem);
  });
});
