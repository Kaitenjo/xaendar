import type { Untracked } from '../../types/untracked.type';

/**
 * The URLs of the history up to the current entry at least, and the index of that entry.
 */
export type Trail = {
  readonly urls: readonly (string | null)[];
  readonly index: number;
};

/**
 * Finds the entry of an URL closest to another one.
 *
 * @param urls - The URLs of the entries.
 * @param url - The URL.
 * @param index - The index of the other entry.
 * @param first - The side looked at first, for two entries as close: `-1` before it, `1` after.
 * @returns How far it is, negative before the other entry, `0` for none.
 */
export function distanceTo(urls: Trail['urls'], url: string, index: number, first: -1 | 1): number {
  for (let step = first; Math.abs(step) <= urls.length; step += first) {
    if (urls[index + step] === url) {
      return step;
    }

    if (urls[index - step] === url) {
      return -step;
    }
  }

  return 0;
}

/**
 * Reads the history: from the Navigation API, or from the navigations it did not follow. Of a move back or forward the
 * browser then tells the URL alone: it is the closest entry of that URL, else a page between the current entry and the
 * one before, which the document knew before it was loaded again.
 *
 * @param navigation - The Navigation API of the document.
 * @param untracked - The navigations it did not follow, `undefined` when it follows them all.
 * @returns The URLs and the index of the current entry.
 */
export function trailOf(navigation: Navigation, untracked: Untracked | undefined): Trail {
  let { index } = untracked?.from ?? navigation.currentEntry!;
  const urls = navigation.entries().slice(0, index + 1).map(({ url }) => url);
  for (const [type, href] of untracked?.moves ?? []) {
    if (type === 'push') {
      urls.splice(++index, Infinity, href);
    } else if (type === 'traverse') {
      const distance = distanceTo(urls, href, index, -1);
      index += distance;
      if (!distance) {
        urls.splice(index, 0, href);
      }
    } else {
      urls[index] = href;
    }
  }

  return { urls, index };
}
