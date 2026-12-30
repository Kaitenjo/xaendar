import type { RouterFeature } from '../../types/router-feature.type';

/**
 * Gives the error page of the routes declaring none (`errorComponent` of a route): shown when a guard, a preload or
 * the loading of a route throws, and for redirects in a loop. The router writes the error to the console, on the server
 * too, as for an `errorComponent` of a route, unless it is the one of `notFound()`.
 *
 * @param errorComponent - The class of the error page.
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withErrorComponent(ErrorPage));
 */
export function withErrorComponent(errorComponent: CustomElementConstructor): RouterFeature {
  return { order: 5, options: { errorComponent } };
}
