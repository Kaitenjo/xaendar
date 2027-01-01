import type { RouterFeature } from '../../types/router-feature.type';
import type { RouteTitle } from '../../types/title-context.type';

/**
 * Gives the error page of the routes declaring none (`errorComponent` of a route): shown when a guard, a preload or
 * the loading of a route throws, and for redirects in a loop. The router writes the error to the console, on the server
 * too, as for an `errorComponent` of a route, unless it is the one of `notFound()`.
 *
 * @param errorComponent - The class of the error page.
 * @param options - The title of the error pages: of this one, and of the `errorComponent` of a route without
 *   `errorTitle`. A function reads what was thrown in `error`, which may be anything. Without it, the document gets back
 *   the title it had before the router wrote one.
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withErrorComponent(ErrorPage, {
 *   title: ({ error }) => isNotFound(error) ? 'Page not found' : 'Something went wrong'
 * }));
 */
export function withErrorComponent(errorComponent: CustomElementConstructor, options?: { readonly title?: string | RouteTitle }): RouterFeature {
  return { order: 5, options: { errorComponent, errorTitle: options?.title } };
}
