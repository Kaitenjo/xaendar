import { describe, expect, it } from 'vitest';
import { FakeNavigation } from '../../testing/fake-navigation';
import type { Untracked } from '../../types/untracked.type';
import { distanceTo, trailOf } from './trail.utils';

/**
 * Makes the navigation of a document loaded on the last of the given URLs.
 *
 * @param urls - The URLs of the entries.
 * @returns The navigation.
 */
function loadedOn(...urls: string[]): Navigation {
  const navigation = new FakeNavigation(urls[0]);
  for (const url of urls.slice(1)) {
    void navigation.navigate(url);
  }

  return navigation as unknown as Navigation;
}

describe('distanceTo()', () => {
  it('finds the closest entry of an URL, the side asked for first', () => {
    const urls = ['a', 'b', 'c', 'b', 'a'];
    expect(distanceTo(urls, 'b', 2, -1)).toBe(-1);
    expect(distanceTo(urls, 'b', 2, 1)).toBe(1);
    expect(distanceTo(urls, 'a', 1, 1)).toBe(-1);
    expect(distanceTo(urls, 'a', 3, -1)).toBe(1);
    expect(distanceTo(urls, 'a', 0, -1)).toBe(4);
    expect(distanceTo(urls, 'd', 2, 1)).toBe(0);
  });
});

describe('trailOf()', () => {
  it('reads the entries of the Navigation API while it follows the document', () => {
    expect(trailOf(loadedOn('a', 'b'), undefined)).toEqual({ urls: ['a', 'b'], index: 1 });
  });

  it('adds the navigations it did not follow', () => {
    const navigation = loadedOn('x', 'a');
    const from = navigation.currentEntry!;
    const moves: Untracked['moves'] = [['push', 'b'], ['push', 'c'], ['replace', 'd'], ['traverse', 'b']];
    expect(trailOf(navigation, { from, moves })).toEqual({ urls: ['x', 'a', 'b', 'd'], index: 2 });
    moves.push(['traverse', 'x'], ['push', 'e'], ['reload', 'e']);
    expect(trailOf(navigation, { from, moves })).toEqual({ urls: ['x', 'e'], index: 1 });
  });

  it('puts a page of before the document was loaded again between the one shown and the one before', () => {
    const navigation = loadedOn('x', 'c');
    expect(trailOf(navigation, { from: navigation.currentEntry!, moves: [['traverse', 'b']] })).toEqual({ urls: ['x', 'b', 'c'], index: 1 });
  });
});
