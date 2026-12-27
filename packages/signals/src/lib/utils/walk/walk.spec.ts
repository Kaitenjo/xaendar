import type { SmallSet } from '@xaendar/common';
import { describe, expect, it } from 'vitest';
import { walk } from './walk';

/**
 * An item of the sets of these specs.
 */
type Item = {
  /**
   * The name the visits are recorded with.
   */
  name: string;
  /**
   * The items under it.
   */
  next?: SmallSet<Item>;
};

/**
 * What holds the first set of a walk.
 */
const root: Item = { name: 'root' };

describe('walk', () => {
  it('visits the items of a set and the ones under each of them, depth-first in their order', () => {
    const visited = new Array<string>();
    const visit = (item: Item) => {
      visited.push(item.name);
      return item.next;
    };
    const first: Item = { name: 'first', next: { name: 'alone', next: [{ name: 'a' }, { name: 'b' }] } };
    const second: Item = { name: 'second', next: new Set([{ name: 'c', next: { name: 'd' } }, { name: 'e' }]) };

    walk<Item>([first, second, { name: 'last', next: [] }], visit, root);
    expect(visited.splice(0)).toEqual(['first', 'alone', 'a', 'b', 'second', 'c', 'd', 'e', 'last']);

    walk<Item>(first, visit, root);
    expect(visited.splice(0)).toEqual(['first', 'alone', 'a', 'b']);

    walk<Item>([], visit, root);
    expect(visited).toEqual([]);
  });

  it('gives each visit what holds the set of its item', () => {
    const visited = new Array<string>();
    const visit = (item: Item, owner: object) => {
      visited.push(`${(owner as Item).name} > ${item.name}`);
      return item.next;
    };
    const branch: Item = { name: 'branch', next: [{ name: 'a', next: { name: 'b' } }, { name: 'c' }] };

    walk<Item>(branch, visit, root);
    walk<Item>([branch, { name: 'd' }], visit, root);

    expect(visited).toEqual(['root > branch', 'branch > a', 'a > b', 'branch > c', 'root > branch', 'branch > a', 'a > b', 'branch > c', 'root > d']);
  });

  it('visits every item though a visit throws, then throws the first exception', () => {
    const visited = new Array<string>();
    const visit = (item: Item) => {
      visited.push(item.name);
      if (!item.next) {
        throw new Error(`visit ${item.name}`);
      }

      return item.next;
    };

    expect(() => walk<Item>([{ name: 'a', next: { name: 'b' } }, { name: 'c' }], visit, root)).toThrow('visit b');
    expect(visited).toEqual(['a', 'b', 'c']);
    expect(() => walk<Item>({ name: 'd' }, visit, root)).toThrow('visit d');
  });

  it('visits a chain of any length', () => {
    let chain: Item = { name: 'end' };
    for (let i = 0; i < 100000; i++) {
      chain = { name: '', next: chain };
    }
    let visits = 0;

    walk<Item>(chain, item => {
      visits++;
      return item.next;
    }, root);

    expect(visits).toBe(100001);
  });
});
