import { describe, expect, it } from 'vitest';
import { isLinear } from './time-growth.testing';

/**
 * Adds numbers up, once for each of the times asked for.
 */
function add(times: number): number {
  let sum = 0;
  for (let i = 0; i < times; i++) {
    sum = (sum + i) % 1_000_003;
  }

  return sum;
}

describe('isLinear()', () => {
  it('tells a time growing with the size from one growing with its square', () => {
    expect(isLinear(size => add(size * 1000), 500)).toBe(true);
    expect(isLinear(size => add(size * size), 500)).toBe(false);
  });

  it('takes a run too short to be timed for a linear one', () => {
    expect(isLinear(() => undefined, 1)).toBe(true);
  });

  it('gives the run what was prepared for each size', () => {
    const lengths = new Set<number>();

    expect(isLinear((text: string) => lengths.add(text.length), 10, size => 'a'.repeat(size))).toBe(true);
    expect([...lengths]).toEqual([10, 80]);
  });
});
