import type { Route } from './route.type';

/**
 * A mistake of a table of routes that `checkRoutes` finds.
 */
export type RouteProblem = {
  /**
   * What is wrong:
   * - `duplicate`: the path of the route is the one of a route before it, which always matches first;
   * - `unreachable`: a route before it (a `**`, a `:name` where it has a static segment) matches every path it would;
   * - `wildcard`: a `**` is followed by other segments, which it takes too;
   * - `redirect`: its `redirectTo` names a parameter, or a `**`, its path does not give;
   * - `repeated`: its path names a parameter a route above it, or itself, names already: `router.params()` holds the last
   *   one alone;
   * - `parameter`: a segment is written as another router writes an optional parameter (`:id?`), a checked one
   *   (`:id(\d+)`) or the rest of the path (`*`, `:rest*`), which this one reads as a name or as a text.
   */
  readonly kind: 'duplicate' | 'unreachable' | 'wildcard' | 'redirect' | 'repeated' | 'parameter';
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
