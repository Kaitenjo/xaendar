import { FakeNavigation } from './fake-navigation';

export type { FakeHistoryEntry, FakeInterceptOptions, FakeNavigateInit } from './fake-navigation';
export { FakeNavigation };
export { checkLinks, type CheckLinksOptions, type DeadLink } from './check-links';
export { checkRoutes } from './check-routes';
export type { RouteProblem } from '../types/route-problem.type';
export { guardContext, preloadParent, startRouter, type RouterHarness, type RouterHarnessOptions } from './router-harness';

/**
 * Installs a {@link FakeNavigation} as the `navigation` of the global object, which `provideRouter` starts the router
 * on: call it before `provideRoot`. Disposing of it (`using`, or `[Symbol.dispose]()` after each test) puts back the
 * `navigation` there was before.
 *
 * @example
 * ```ts
 * using navigation = installFakeNavigation('http://localhost/users/1');
 * await provideRoot(provideRouter(routes));
 * await inject(document, Router).navigate('/users/2');
 * expect(navigation.currentEntry.url).toBe('http://localhost/users/2');
 * ```
 *
 * @param url - The URL of the first entry, the one of the document by default.
 * @param state - The state of the first entry.
 * @returns The fake, disposable.
 */
export function installFakeNavigation(url: string = globalThis.location.href, state?: unknown): FakeNavigation & Disposable {
  const global = globalThis as { navigation?: unknown };
  const had = 'navigation' in global;
  const previous = global.navigation;
  const navigation = new FakeNavigation(url, state);
  global.navigation = navigation;
  return Object.assign(navigation, {
    [Symbol.dispose](): void {
      if (global.navigation !== navigation) {
        return;
      }

      if (had) {
        global.navigation = previous;
      } else {
        delete global.navigation;
      }
    }
  });
}
