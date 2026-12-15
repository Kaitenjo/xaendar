import { inject, provideInitializer, type InitializerProvider, type ValueProvider } from '@xaendar/di';
import { Router } from '../../models/router/router.model';
import { ROUTES } from '../../tokens/routes.token';
import type { Route } from '../../types/route.type';

/**
 * Gives the router to the root of the application: the routes, the `Router` and its start, which the promise of
 * `provideRoot` waits for (the routes of the current URL loaded). Spread it into the providers of `provideRoot`, called
 * once.
 *
 * @param routes - The routes, as `defineRoutes` types them.
 * @returns The providers.
 *
 * @example
 * ```ts
 * await provideRoot([...provideRouter(routes), ThemeService]);
 * ```
 */
export function provideRouter(routes: readonly Route[]): readonly [ValueProvider<readonly Route[]>, typeof Router, InitializerProvider] {
  return [
    { token: ROUTES, value: routes },
    Router,
    provideInitializer(() => inject(Router).start())
  ];
}
