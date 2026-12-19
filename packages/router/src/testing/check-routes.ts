import type { Route } from '../types/route.type';
import { encodePath } from '../utils/match/match.utils';

/**
 * A mistake of a table of routes that {@link checkRoutes} finds.
 */
export type RouteProblem = {
  /**
   * What is wrong:
   * - `duplicate`: the path of the route is the one of a route before it, which always matches first;
   * - `unreachable`: a route before it (a `**`, a `:name` where it has a static segment) matches every path it would;
   * - `wildcard`: a `**` is followed by other segments, which it takes too;
   * - `redirect`: its `redirectTo` names a parameter, or a `**`, its path does not give.
   */
  readonly kind: 'duplicate' | 'unreachable' | 'wildcard' | 'redirect';
  /**
   * The path of the route from the root of the table, with the paths of the routes it is nested in.
   */
  readonly path: string;
  /**
   * The route.
   */
  readonly route: Route;
  /**
   * The route before it that takes its paths, for `duplicate` and `unreachable`.
   */
  readonly by?: Route;
  /**
   * The problem, in a sentence.
   */
  readonly message: string;
};

/**
 * A route of a level of the table, as the check reads it.
 */
type Entry = {
  readonly route: Route;
  readonly segments: readonly string[];
  readonly path: string;
};

/**
 * Checks a table of routes for the mistakes the router cannot tell at runtime, since each of them is a table that
 * works: a route no path reaches, because a route before it (the same path, a `:name`, a `**`) always matches first;
 * a `**` followed by segments it swallows; a `redirectTo` naming a parameter its path does not give. A route with a
 * `canMatch` guard may let the next ones match, so it never hides them. For a spec of the table, or a warning while
 * developing: nothing of it is in the bundle of an application.
 *
 * @param routes - The table, as given to `provideRouter`.
 * @returns The problems found, in the order of the table: none for a table without them.
 *
 * @example
 * ```ts
 * it('has no route out of reach', () => {
 *   expect(checkRoutes(routes).map(problem => problem.message)).toEqual([]);
 * });
 * ```
 */
export function checkRoutes(routes: readonly Route[]): RouteProblem[] {
  const problems = new Array<RouteProblem>();
  checkLevel(routes, '', new Set(), problems);
  return problems;
}

/**
 * Checks the routes of a level, then the ones nested in each.
 *
 * @param routes - The routes of the level.
 * @param prefix - The path of the routes they are nested in.
 * @param inherited - The parameters those routes give.
 * @param problems - The problems found, added to.
 */
function checkLevel(routes: readonly Route[], prefix: string, inherited: ReadonlySet<string>, problems: RouteProblem[]): void {
  const before = new Array<Entry>();
  for (const route of routes) {
    const segments = route.path.split('/').filter(Boolean).map(segment => segment.charCodeAt(0) === 58 /* : */ ? segment : encodePath(segment));
    const path = `${prefix}/${segments.join('/')}`.replace(/\/+$/, '') || '/';
    const entry: Entry = { route, segments, path };
    const wildcard = segments.indexOf('**');
    if (wildcard !== -1 && wildcard < segments.length - 1) {
      problems.push({ kind: 'wildcard', path, route, message: `"${path}": the segments after "**" are never read, "**" takes the rest of the path` });
    }

    const hidden = before.map(earlier => ({ earlier, how: hides(earlier, entry) })).find(({ how }) => how !== undefined);
    if (hidden) {
      const { earlier, how } = hidden;
      problems.push({
        kind: how!,
        path,
        route,
        by: earlier.route,
        message: how === 'duplicate'
          ? `"${path}": the same path as a route before it, which always matches first`
          : `"${path}": never reached, the route "${earlier.path}" before it matches every path it would`
      });
    }

    const params = new Set(inherited);
    for (const segment of segments) {
      if (segment.charCodeAt(0) === 58 /* : */) {
        params.add(segment.slice(1));
      }
    }

    if (route.redirectTo !== undefined) {
      // the segments the router fills, read as it reads them
      for (const [, , name] of route.redirectTo.matchAll(/(^|\/)(?::([^/?#]+)|\*\*(?=[/?#]|$))/g)) {
        if (name === undefined ? wildcard === -1 : !params.has(name)) {
          problems.push({ kind: 'redirect', path, route, message: `"${path}": its redirectTo "${route.redirectTo}" reads ${name === undefined ? '"**"' : `":${name}"`}, which its path does not give` });
        }
      }
    }

    // the routes nested in a route out of reach are out of reach with it: told once
    if (!hidden && route.children) {
      checkLevel(route.children, path === '/' ? '' : path, params, problems);
    }

    before.push(entry);
  }
}

/**
 * Tells whether a route takes every path a route after it would match.
 *
 * @param earlier - The route before.
 * @param later - The route after.
 * @returns `duplicate` for the same path, `unreachable` when the first covers the second, else `undefined`.
 */
function hides(earlier: Entry, later: Entry): 'duplicate' | 'unreachable' | undefined {
  // a guard may refuse the path: the next routes are then tried
  if (earlier.route.canMatch) {
    return undefined;
  }

  const a = earlier.segments;
  const b = later.segments;
  let same = a.length === b.length;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '**') {
      // the rest of the path, whatever the second route and its nested routes read of it
      return same && b[i] === '**' ? 'duplicate' : 'unreachable';
    }

    const isParam = a[i].charCodeAt(0) === 58 /* : */;
    if (i >= b.length || b[i] === '**' || (isParam ? false : a[i] !== b[i])) {
      return undefined;
    }

    same &&= isParam === (b[i].charCodeAt(0) === 58 /* : */);
  }

  // the first takes the paths of its own length: the second is hidden unless its nested routes match longer ones
  if (a.length !== b.length || (later.route.children?.length && later.route.redirectTo === undefined)) {
    return undefined;
  }

  return same ? 'duplicate' : 'unreachable';
}
