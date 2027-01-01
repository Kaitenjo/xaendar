import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { defineRouterOutlet, ROUTER_OUTLET_TAG, type RouterOutlet } from '../elements/router-outlet/router-outlet.element';
import { Router } from '../models/router/router.model';
import type { ProposedTarget, RouteTarget } from '../types/route-path.type';
import type { GuardContext, GuardInject } from '../types/guard.type';
import type { NavigateOptions } from '../types/navigate-options.type';
import type { NavigationOutcome } from '../types/navigation-outcome.type';
import type { Route } from '../types/route.type';
import type { RouterFeature } from '../types/router-feature.type';
import { firstValues } from '../utils/query/query.utils';
import { provideRouter } from '../utils/provide-router/provide-router.utils';
import { FakeNavigation } from './fake-navigation';

/**
 * How {@link startRouter} starts the router of a spec.
 */
export type RouterHarnessOptions = {
  /**
   * The URL shown first, from the root of the application: `/` by default.
   */
  readonly url?: string;
  /**
   * The `<base href>` of the document (`/en/`), under which the `url` is then written, and which is the first URL
   * without one: the one of the document by default. Disposing of the harness puts back the one there was, which
   * `withBases()` changes too.
   */
  readonly base?: string;
  /**
   * The state of the first entry of the history, which `router.data()` gives.
   */
  readonly state?: unknown;
  /**
   * The features of the router, as the application gives them to `provideRouter`: `withGuards()` as soon as a route
   * declares a guard or a redirect, `withPreloads()` as soon as one declares a preload.
   */
  readonly features?: readonly RouterFeature[];
  /**
   * The other providers of the root: the services the pages and the guards inject, or their test doubles.
   */
  readonly providers?: readonly unknown[];
};

/**
 * The router of a spec, started by {@link startRouter}: disposing of it (`using`, or `[Symbol.dispose]()` after the
 * test) removes its outlet and stops the root of the document.
 */
export type RouterHarness = Disposable & {
  /**
   * The router.
   */
  readonly router: Router;
  /**
   * The Navigation API it follows.
   */
  readonly navigation: FakeNavigation;
  /**
   * The outlet showing the routes, in the `body` of the document.
   */
  readonly outlet: RouterOutlet;
  /**
   * The element of the page shown by the outlet, `undefined` while it shows none.
   *
   * @returns The element.
   */
  page<Page extends Element = HTMLElement>(): Page | undefined;
  /**
   * Navigates as `router.navigate` does, then waits for the outlets to show the page.
   *
   * @param target - The target of the navigation.
   * @param options - Its options.
   * @returns The outcome of the navigation.
   */
  navigate<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: NavigateOptions): Promise<NavigationOutcome>;
  /**
   * Goes back as the button of the browser does, then waits for the outlets to show the page.
   */
  back(): Promise<void>;
  /**
   * Waits for the navigation in progress to be over, its guards, preloads and lazy routes included, then for the outlets
   * to show what the router decided: after a navigation the spec started itself, or a page it clicks in.
   */
  settled(): Promise<void>;
};

/**
 * Waits for the navigations to be over, the one the page shown starts as it connects included, for the outlets, and for
 * what the page they show queues as it connects.
 *
 * @param router - The router.
 */
async function waitForPage(router: Router): Promise<void> {
  const navigating = new Signal.Computed(() => router.navigating());
  do {
    while (navigating.get()) {
      await new Promise<void>(resolve => {
        const watcher = new Signal.subtle.Watcher(() => {
          resolve();
          // nothing may be unwatched while the signals notify
          queueMicrotask(() => watcher.unwatch(navigating));
        });
        watcher.watch(navigating);
      });
    }

    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  } while (navigating.get());
}

/**
 * Starts the router of a spec on a table of routes, as an application does: a {@link FakeNavigation} showing the URL
 * (happy-dom and jsdom have no Navigation API), the root of the document with `provideRouter` and the providers
 * given, and an `<xd-router-outlet>` in the `body`, which shows the page. It resolves once the first URL is shown, its
 * guards, preloads and lazy routes over.
 *
 * @param routes - The table, or the routes under test.
 * @param options - The URL shown first, the features of the router and the providers of the root.
 * @returns The router, its outlet and what a spec does with them.
 *
 * @example
 * ```ts
 * it('sends a visitor to the login', async () => {
 *   using app = await startRouter(routes, { url: '/account', features: [withGuards()], providers: [{ token: Session, value: { user: null } }] });
 *   expect(app.router.path()).toBe('/login');
 *   expect(app.page()).toBeInstanceOf(LoginPage);
 * });
 * ```
 */
export async function startRouter(routes: readonly Route[], options: RouterHarnessOptions = {}): Promise<RouterHarness> {
  const global = globalThis as { navigation?: unknown };
  const had = 'navigation' in global;
  const previous = global.navigation;
  const element = document.querySelector('base[href]');
  const href = element?.getAttribute('href') ?? '';
  if (options.base !== undefined) {
    (element ?? document.head.appendChild(document.createElement('base'))).setAttribute('href', options.base);
  }

  const navigation = new FakeNavigation(new URL(options.url ?? options.base ?? '/', document.baseURI).href, options.state);
  global.navigation = navigation;
  const restore = (): void => {
    if (element) {
      element.setAttribute('href', href);
    } else {
      document.querySelector('base[href]')?.remove();
    }

    if (had) {
      global.navigation = previous;
    } else {
      delete global.navigation;
    }
  };
  const stop = (): void => {
    disposeProviders(document);
    resetRoot();
    restore();
  };

  let started: Promise<void>;
  try {
    started = provideRoot([...provideRouter(routes, ...options.features ?? []), ...options.providers ?? []] as never);
  } catch (error) {
    // Refused before it was set: the root there is the one of another start, left as it is
    restore();
    throw error;
  }

  try {
    await started;
  } catch (error) {
    stop();
    throw error;
  }

  defineRouterOutlet();
  const outlet = document.body.appendChild(document.createElement(ROUTER_OUTLET_TAG)) as RouterOutlet;
  const router = inject(document, Router);
  const settled = (): Promise<void> => waitForPage(router);
  await settled();
  return {
    router,
    navigation,
    outlet,
    page: <Page extends Element>() => (outlet.firstElementChild ?? undefined) as Page | undefined,
    async navigate(target, navigateOptions) {
      const outcome = await router.navigate(target, navigateOptions);
      await settled();
      return outcome;
    },
    async back() {
      if (navigation.index > 0) {
        // A guard refusing the move rejects it: the page shown then tells, as after a back button
        await navigation.traverse(navigation.index - 1).finished!.catch(() => undefined);
      }

      await settled();
    },
    settled,
    [Symbol.dispose]() {
      outlet.remove();
      stop();
    }
  };
}

/**
 * Makes the second argument a preload is called with, for the spec of one alone: the function answering what the
 * routes above it preloaded.
 *
 * @param values - The values of the routes above, by key: none by default.
 * @returns The function, for `preload(guardContext(…), preloadParent(…))`.
 *
 * @example
 * ```ts
 * it('loads the posts of the user its parent preloaded', async () => {
 *   expect(await posts(guardContext({ url: '/users/42/posts' }), preloadParent({ user: { id: 42 } }))).toHaveLength(3);
 * });
 * ```
 */
export function preloadParent(values: Readonly<Record<string, unknown>> = {}): () => Promise<Readonly<Record<string, unknown>>> {
  return () => Promise.resolve(values);
}

/**
 * Makes the context a guard or a preload is called with, for the spec of one of them alone, without a router: what
 * is given replaces its defaults, and the path and the query are read from the `url` given. A preload takes
 * {@link preloadParent} as its second argument.
 *
 * @param context - What the guard reads: its `url` from the root of the application (`/` by default), the `params`,
 *   the `data`, the page left (`from`), the `navigationType` (`push` by default), its `route`, the `request` of the
 *   server, and `inject`, which reads the root of the document by default.
 * @returns The context.
 *
 * @example
 * ```ts
 * it('lets a signed-in user in', () => {
 *   const inject = ((token: unknown) => token === Session ? { user: 'ada' } : undefined) as GuardContext['inject'];
 *   expect(signedIn(guardContext({ url: '/account?tab=a', inject }))).toBe(true);
 * });
 * ```
 */
export function guardContext(context: Partial<GuardContext> = {}): GuardContext {
  const url = new URL(context.url ?? '/', 'http://localhost');
  // the route given, or the default one, the very object `matches` holds: a spec of a guard reading the routes above
  // gives them
  const route = context.route ?? { path: url.pathname.slice(1) };
  return {
    path: url.pathname,
    params: {},
    query: firstValues(url.search),
    data: undefined,
    from: { url: '/', path: '/', params: {} },
    navigationType: 'push',
    route,
    matches: [route],
    inject: ((token: never, injectOptions?: never) => inject(document, token, injectOptions)) as GuardInject,
    signal: new AbortController().signal,
    request: undefined,
    response: undefined,
    ...context,
    url: url.pathname + url.search + url.hash
  };
}
