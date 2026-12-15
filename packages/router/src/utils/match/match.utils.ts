import type { RouteRecord } from '../../models/route-record/route-record.model';
import type { RouteMatch } from '../../types/route-match.type';

/**
 * A match of no route.
 */
const NO_MATCH: RouteMatch = Object.freeze({ records: Object.freeze([]), params: Object.freeze({}) });

/**
 * Matches a path against the records of the routes: the first route, in the order of the table, whose segments match
 * the beginning of the path and whose nested routes match the rest, or which has no segment left to match. A route
 * with nested routes matches the end of the path alone too, its outlet then empty.
 *
 * @param records - The records of the routes.
 * @param path - The path, from the root of the application (`/users/42`), decoded or not.
 * @returns The records matched and their parameters, none when no route matches.
 */
export function matchRoutes(records: readonly RouteRecord[], path: string): RouteMatch {
  const segments = path.split('/').filter(Boolean);
  const chain: RouteRecord[] = [];
  const params: Record<string, string> = {};
  return matchIn(records, segments, 0, chain, params) ? { records: chain, params } : NO_MATCH;
}

/**
 * Matches the segments from an index against a list of records, filling the chain and the parameters of the first
 * match.
 *
 * @param records - The records tried, in order.
 * @param segments - The segments of the path.
 * @param start - The index of the first segment left.
 * @param chain - The records matched by the outer routes, completed on a match.
 * @param params - The parameters of the outer routes, completed on a match.
 * @returns Whether a record matched.
 */
function matchIn(records: readonly RouteRecord[], segments: readonly string[], start: number, chain: RouteRecord[], params: Record<string, string>): boolean {
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    const found: Record<string, string> = {};
    const end = matchSegments(record.segments, segments, start, found);
    if (end === -1) {
      continue;
    }

    chain.push(record);
    if ((record.children.length && matchIn(record.children, segments, end, chain, params)) || end === segments.length) {
      // the outer route's parameters are added last only where an inner one has not set them
      for (const name in found) {
        params[name] ??= found[name];
      }

      return true;
    }

    chain.pop();
  }

  return false;
}

/**
 * Matches the segments of a route against the ones of the path from an index.
 *
 * @param routeSegments - The segments of the route.
 * @param segments - The segments of the path.
 * @param start - The index of the first segment left.
 * @param found - Receives the parameters of the route.
 * @returns The index of the first segment the route leaves, `-1` when it does not match.
 */
function matchSegments(routeSegments: readonly string[], segments: readonly string[], start: number, found: Record<string, string>): number {
  let index = start;
  for (let i = 0; i < routeSegments.length; i++) {
    const routeSegment = routeSegments[i];
    if (routeSegment === '**') {
      return segments.length;
    }

    if (index === segments.length) {
      return -1;
    }

    const segment = segments[index++];
    if (routeSegment.charCodeAt(0) === 58 /* : */) {
      found[routeSegment.slice(1)] = decode(segment);
    } else if (routeSegment !== segment) {
      return -1;
    }
  }

  return index;
}

/**
 * Decodes a segment of the path, keeping it as it is when it is not valid percent-encoding.
 *
 * @param segment - The segment.
 * @returns The decoded segment.
 */
function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
