import { isUsable, type Rankable, type Ranked } from '../../shared/domain/ranking';

/** Why there is nothing to suggest: filters removed all, none found, all full, or none known to have space. */
export type ResultsProblem = 'filtered' | 'none' | 'full' | 'no-space';

export function resultsProblem<T extends Rankable>(ranked: Ranked<T>): ResultsProblem | null {
  const all = [...ranked.main, ...ranked.unavailable];
  if (all.length === 0) return ranked.filteredOut > 0 ? 'filtered' : 'none';
  if (all.every((row) => row.status === 'full')) return 'full';
  return ranked.main.some(isUsable) ? null : 'no-space';
}
