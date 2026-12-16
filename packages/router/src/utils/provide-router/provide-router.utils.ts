import { inject, provideInitializer, type InitializerProvider, type ValueProvider } from '@xaendar/di';
import { Router, START } from '../../models/router/router.model';
import { ROUTER_OPTIONS } from '../../tokens/router-options.token';
import { ROUTES } from '../../tokens/routes.token';
import type { Route } from '../../types/route.type';
import type { RouterOptions } from '../../types/router-options.type';

/**
 * Gives the router to the root of the application: the routes, the `Router` and its start from the document of the root,
 * which the promise of `provideRoot` waits for (the routes of the current URL loaded), and `renderPage` of `@xaendar/ssr`
 * on the server (the route of the request rendered, see `Router.start`). Spread it into the providers of `provideRoot`, called
 * once.
 *
 * @param routes - The routes, as `defineRoutes` types them.
 * @param options - The options of the router: the error page of the routes declaring none.
 * @returns The providers.
 *
 * @example
 * ```ts
 * await provideRoot([...provideRouter(routes, { errorComponent: ErrorPage }), ThemeService]);
 * ```
 */
export function provideRouter(routes: readonly Route[], options: RouterOptions = {}): readonly [ValueProvider<readonly Route[]>, ValueProvider<RouterOptions>, typeof Router, InitializerProvider] {
  return [
    { token: ROUTES, value: routes },
    { token: ROUTER_OPTIONS, value: options },
    Router,
    provideInitializer(owner => inject(Router)[START](owner))
  ];
}
