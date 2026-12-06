import { describe, expect, it, vi } from 'vitest';
import { forEachSettled } from './for-each-settled';

describe('forEachSettled', () => {
  it('visits a single item, an array and a Set, with the argument', () => {
    const visit = vi.fn();
    const first = {};
    const second = {};

    forEachSettled(first, visit, 'single');
    forEachSettled([first, second], visit, 'array');
    forEachSettled(new Set([second]), visit, 'set');

    expect(visit.mock.calls).toEqual([[first, 'single'], [first, 'array'], [second, 'array'], [second, 'set']]);
  });

  it('visits every item though a visit throws, then throws the first exception', () => {
    const visited = new Array<number>();
    const visit = (item: { id: number }) => {
      visited.push(item.id);
      if (item.id !== 2) {
        throw new Error(`visit ${item.id}`);
      }
    };

    expect(() => forEachSettled([{ id: 1 }, { id: 2 }, { id: 3 }], visit, undefined)).toThrow('visit 1');
    expect(() => forEachSettled(new Set([{ id: 2 }, { id: 3 }]), visit, undefined)).toThrow('visit 3');
    expect(visited).toEqual([1, 2, 3, 2, 3]);
  });
});
