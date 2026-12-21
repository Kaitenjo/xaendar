import type { Route } from '../../types/route.type';

/**
 * Types a table of routes, as written: the routes are the ones `provideRouter` takes, unchanged.
 *
 * @param routes - The routes, in the order they are tried.
 * @returns The same routes.
 */
export function defineRoutes<const Routes extends readonly Route[]>(routes: Routes): Routes {
  return routes;
}
