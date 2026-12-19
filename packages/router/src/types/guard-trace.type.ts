import type { Route } from './route.type';

/**
 * What a guard or a preload of a route answered during a navigation, which `withGuardTrace()` reports.
 */
export type GuardTrace = {
  /**
   * What was called: a guard of the route, or one of its preloads.
   */
  readonly kind: 'canMatch' | 'canActivate' | 'canDeactivate' | 'preload';
  /**
   * The route declaring it.
   */
  readonly route: Route;
  /**
   * The path of that route from the root of the table, with the paths of the routes it is nested in.
   */
  readonly path: string;
  /**
   * The key of the preload, `undefined` for a guard.
   */
  readonly name: string | undefined;
  /**
   * The URL guarded, from the root of the application: path, query and fragment. After a redirect, its target.
   */
  readonly url: string;
  /**
   * What it answered: `true`, `false` or a redirect for a guard, the value loaded for a preload. `undefined` when it
   * threw.
   */
  readonly result: unknown;
  /**
   * What it threw or rejected with, `undefined` when it answered.
   */
  readonly error: unknown;
  /**
   * How long it took to answer, in milliseconds: `0` for an answer given at once.
   */
  readonly duration: number;
};
