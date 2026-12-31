import { inject, provideRootInitializer, type ClassProvider, type InitializerProvider, type ValueProvider } from '@xaendar/di';
import { served } from '../../features/server/server.feature';
import { Router, START } from '../../models/router/router.model';
import { ROUTER_OPTIONS } from '../../tokens/router-options.token';
import { ROUTES } from '../../tokens/routes.token';
import type { Route } from '../../types/route.type';
import type { RouterFeature } from '../../types/router-feature.type';
import type { RouterOptions } from '../../types/router-options.type';
import { SERVER } from '../build-flags/build-flags.utils';

/**
 * The classes of the router extended by the features, by the places of those features: one class per set of features,
 * whatever the number of routers (one per request on the server).
 */
const EXTENDED = /* @__PURE__ */ new Map<string, typeof Router>();

/**
 * Gives the providers of the router of an application, for `provideRoot`: the routes, the router and its start, whose
 * promise `provideRoot` waits for (the classes of the routes of the current URL loaded). The router does what its
 * routes need only with the features given: `withGuards()` for guards and redirects, `withPreloads()` for preloads,
 * `withHead()`, `withTitle()`, `withErrorComponent()`, `withViewTransitions()`, `withAnnouncer()`; an application
 * bundles the ones it gives only.
 *
 * @param routes - The routes of the application, a constant: the server reads them once, for all the requests.
 * @param features - The features of the router, in any order; given twice, the last one wins.
 * @returns The providers.
 * @example
 * await provideRoot([...provideRouter(routes, withGuards(), withAnnouncer()), ...providers]);
 */
export function provideRouter(routes: readonly Route[], ...features: readonly RouterFeature[]): readonly [ValueProvider<readonly Route[]>, ValueProvider<RouterOptions>, ClassProvider<Router>, InitializerProvider<'root'>] {
  const options: RouterOptions = {};
  const extensions = new Map<number, (Base: typeof Router) => typeof Router>();
  for (const { order, extend, options: given } of features) {
    Object.assign(options, given);
    if (extend) {
      extensions.set(order, extend);
    }
  }

  const orders = [...extensions.keys()].sort((first, second) => first - second);
  const key = orders.join();
  let extended = EXTENDED.get(key);
  if (!extended) {
    // the rendering of a request first, under the features: left out of the bundle of the browser
    extended = orders.reduce((Base, order) => extensions.get(order)!(Base), SERVER ? served(Router) : Router);
    EXTENDED.set(key, extended);
  }

  return [
    { token: ROUTES, value: routes },
    { token: ROUTER_OPTIONS, value: options },
    { token: Router, class: extended },
    provideRootInitializer(owner => inject(Router)[START](owner))
  ];
}
