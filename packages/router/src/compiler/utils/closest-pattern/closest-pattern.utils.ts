import { decode } from '../../../utils/match/match.utils';
import { COMPUTED_PART } from '../../constants/computed-part.constant';
import type { RouteTable } from '../../types/route-table.type';
import { listTargetRoutes } from '../route-table/route-table.utils';

/**
 * Finds the route a target matching none was likely meant for: one with as many segments, each static one a typing mistake
 * away from the one written.
 *
 * @param target - The text of the target, `COMPUTED_PART` for each part computed by the code.
 * @param table - The table of the application.
 * @returns The path of the closest route, `undefined` when none is really close.
 */
export function findClosestPattern(target: string, table: RouteTable): string | undefined {
  const written = target.split(/[?#]/, 1)[0]!.split('/').filter(Boolean);
  let closest: string | undefined;
  let closestDistance = Infinity;
  for (const { segments, pattern } of listTargetRoutes(table)) {
    const distance = distanceOf(written, segments);
    if (distance < closestDistance) {
      closest = pattern;
      closestDistance = distance;
    }
  }

  return closest;
}

/**
 * Tells how far the segments of a target are from the ones of a route.
 *
 * @param written - The segments of the target.
 * @param segments - The segments of the route.
 * @returns The mistakes to correct, `Infinity` when the target is not a mistyped path of the route.
 */
function distanceOf(written: readonly string[], segments: readonly string[]): number {
  let distance = 0;
  for (let i = 0; i < segments.length; i++) {
    if (segments[i] === '**') {
      return distance;
    }

    if (i === written.length) {
      return Infinity;
    }

    if (!segments[i].startsWith(':')) {
      distance += segmentDistance(written[i], segments[i]);
    }
  }

  return written.length === segments.length ? distance : Infinity;
}

/**
 * Tells how many mistakes separate two segments: none for the same one, one when only the case or the encoding differs, else
 * the characters added, left out, replaced or swapped, at most one every three.
 *
 * @param written - The segment written.
 * @param segment - The segment of the route.
 * @returns The mistakes, `Infinity` for two segments that are not alike.
 */
function segmentDistance(written: string, segment: string): number {
  if (written === segment) {
    return 0;
  }

  // Only a parameter takes a computed segment
  if (written.includes(COMPUTED_PART)) {
    return Infinity;
  }

  const a = decode(written).toLowerCase();
  const b = decode(segment).toLowerCase();
  if (a === b) {
    return 1;
  }

  const limit = Math.floor(Math.max(a.length, b.length) / 3);
  // The lengths alone tell too many characters are missing: nothing is compared for them
  const distance = Math.abs(a.length - b.length) > limit ? Infinity : countEdits(a, b);
  return distance > limit ? Infinity : distance;
}

/**
 * Counts the edits turning a text into another one: a character added, left out or replaced, or two next to each other swapped.
 *
 * @param a - A text.
 * @param b - Another one.
 * @returns The edits.
 */
function countEdits(a: string, b: string): number {
  // The rows of the table of the distances of the beginnings of the two texts: the last one, and the two before it
  let beforePrevious = new Array<number>();
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
    }

    beforePrevious = previous;
    previous = row;
  }

  return previous[b.length];
}
