import { describe, it, expect } from 'vitest';
import { buildMetaScorer, type MetaStat } from './metaPriority';

const pool: MetaStat[] = [
  { banRate: 60, pickRate: 25, winRate: 53, tier: 'S+', matches: 5000 },
  { banRate: 5, pickRate: 22, winRate: 51, tier: 'A', matches: 5000 },
  { banRate: 40, pickRate: 3, winRate: 50, tier: 'S', matches: 5000 },
  { banRate: 1, pickRate: 1, winRate: 47, tier: 'C', matches: 5000 },
  { banRate: 0, pickRate: 0, winRate: 0, tier: null, matches: 5000 },
];

describe('buildMetaScorer', () => {
  const score = buildMetaScorer(pool);

  it('high ban + high pick outranks a single strong signal', () => {
    expect(score(pool[0]).demand).toBeGreaterThan(score(pool[1]).demand);
    expect(score(pool[0]).demand).toBeGreaterThan(score(pool[2]).demand);
  });

  it('high pick rate with low ban rate still has demand', () => {
    expect(score(pool[1]).demand).toBeGreaterThan(score(pool[3]).demand);
    expect(score(pool[1]).demand).toBeGreaterThan(0.4);
  });

  it('missing stats and all-zero rows score 0, never NaN', () => {
    expect(score(undefined)).toEqual({ demand: 0, strength: 0, priority: 0 });
    expect(score({})).toEqual({ demand: 0, strength: 0, priority: 0 });
    expect(score(pool[4]).priority).toBe(0);
    expect(score({ banRate: NaN, pickRate: Infinity }).demand).toBe(0);
  });

  it('small samples are shrunk, outliers stay bounded', () => {
    const small = score({ ...pool[0], matches: 10 });
    expect(small.priority).toBeLessThan(score(pool[0]).priority);
    const huge = score({ banRate: 9999, pickRate: 9999, winRate: 9999, tier: 'S+', matches: 1e9 });
    expect(huge.priority).toBeLessThanOrEqual(1);
  });

  it('is deterministic', () => {
    expect(score(pool[0])).toEqual(buildMetaScorer(pool)(pool[0]));
  });
});
