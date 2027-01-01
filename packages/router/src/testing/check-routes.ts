import type { RouteProblem } from '../types/route-problem.type';
import type { Route } from '../types/route.type';
import { findRouteProblems } from '../utils/check-routes/check-routes.utils';

/**
 * Checks a table of routes for the mistakes the router cannot tell at runtime, since each of them is a table that
 * works: a route no path reaches, because a route before it (the same path, a `:name`, a `**`) always matches first;
 * a `**` followed by segments it swallows; a `redirectTo` naming a parameter its path does not give; a `:id?`, a
 * `:id(\d+)` or a `*` of another router. A route with a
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
  return findRouteProblems(routes, false);
}
