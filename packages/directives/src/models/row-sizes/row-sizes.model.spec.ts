import { describe, expect, it } from 'vitest';
import { RowSizes } from './row-sizes.model';

describe('RowSizes', () => {
  it('places rows of the same size by a multiplication, a place out of the list giving its first or last row', () => {
    const sizes = new RowSizes(40);
    sizes.reset(10);

    expect([0, 3, 10].map(index => sizes.offsetOf(index))).toEqual([0, 120, 400]);
    expect([-5, 0, 39, 40, 399, 5000].map(offset => sizes.indexAt(offset))).toEqual([0, 0, 0, 1, 9, 9]);
  });

  it('gives the places of the rows summed one by one, whatever their differences', () => {
    const heights = Array.from({ length: 37 }, (_, index) => 5 + index * 31 % 50);
    const sizes = new RowSizes(20);
    sizes.reset(heights.length);
    heights.forEach((height, index) => sizes.add(index, height - 20));

    let offset = 0;
    for (let i = 0; i < heights.length; i++) {
      expect(sizes.offsetOf(i)).toBe(offset);
      expect(sizes.indexAt(offset)).toBe(i);
      expect(sizes.indexAt(offset + heights[i] - 0.5)).toBe(i);
      offset += heights[i];
    }

    expect(sizes.offsetOf(37)).toBe(offset);
    expect(sizes.indexAt(offset + 100)).toBe(36);
  });

  it('starts again without differences, and has nothing in a list without rows', () => {
    const sizes = new RowSizes(20);
    sizes.reset(3);
    sizes.add(0, 100);
    expect(sizes.offsetOf(1)).toBe(120);

    sizes.reset(0);
    expect(sizes.offsetOf(0)).toBe(0);
    expect(sizes.indexAt(50)).toBe(0);
  });
});
