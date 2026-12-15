import { inject, provideInitializer, type InitializerProvider, type ValueProvider } from '@xaendar/di';
import { Router } from '../../models/router/router.model';
import { COMPONENT_INPUT_BINDING } from '../../tokens/component-input-binding.token';
import { ROUTES } from '../../tokens/routes.token';
import type { Route } from '../../types/route.type';
import type { RouterFeature } from '../../types/router-feature.type';

/**
 * Gives the router to the root of the application: the routes, the `Router` and its start, which the promise of
 * `provideRoot` waits for (the routes of the current URL loaded). Spread it into the providers of `provideRoot`, called
 * once.
 *
 * @param routes - The routes, as `defineRoutes` types them.
 * @param features - The options of the router: `withComponentInputBinding()`.
 * @returns The providers.
 *
 * @example
 * ```ts
 * await provideRoot([...provideRouter(routes, withComponentInputBinding()), ThemeService]);
 * ```
 */
export function provideRouter(routes: readonly Route[], ...features: readonly RouterFeature[]): readonly [ValueProvider<readonly Route[]>, typeof Router, InitializerProvider, ...RouterFeature[]] {
  return [
    { token: ROUTES, value: routes },
    Router,
    provideInitializer(() => inject(Router).start()),
    ...features
  ];
}

/**
 * Makes the outlets write into the element of each route the values it is shown with, into its inputs named as a key:
 * the query (first value of each key), then the parameters of the route and of its parents, then the data of the
 * navigation when it is a plain object, then the values the route and its parents preloaded, each overriding the ones
 * before (a preload wins). Written before the element connects, then at every navigation keeping it; a key bound
 * before and gone is written `undefined`.
 *
 * N.B. The inputs of a component of `@xaendar/core` (`@Property`, `@Model`, by the name of the property, never the
 * alias), else the properties with a setter its class or a parent below `HTMLElement` declares: the query of a link
 * written by anyone never reaches a field, a method, an `@Inject` of a component or a property of `HTMLElement`
 * (`innerHTML`).
 *
 * @returns The option, for `provideRouter`.
 *
 * @example
 * ```ts
 * await provideRoot(provideRouter(routes, withComponentInputBinding()));
 * // users/:id → the `id` input of the page
 * ```
 */
export function withComponentInputBinding(): RouterFeature {
  return { token: COMPONENT_INPUT_BINDING, value: true };
}
