import { PREFETCH, type Router } from '../../models/router/router.model';
import type { ProposedTarget, RouteTarget } from '../../types/route-path.type';

/**
 * What {@link prefetch} loads beyond the code of the routes.
 */
export type PrefetchOptions = {
  /**
   * Whether the routes also preload their values (their `preload`), which the navigation to the URL then takes
   * instead of calling them again: only with `withPreloads()`. No guard is called first: never for a preload relying on
   * a guard of its route to have let the user in. `false` by default.
   */
  readonly preloads?: boolean;
};

/**
 * Loads ahead what a navigation to an URL will ask for, so that it shows at once: the classes of the lazy routes the
 * URL matches (their `load`) and, when asked, the values they preload. Call it when a navigation becomes likely: a
 * link hovered or coming into view (`@@prefetch` of `@xaendar/router-directives` does both), a step of a form
 * completed.
 *
 * No guard is called: a route with `canMatch` is taken as matching, and a route redirecting loads nothing. The values
 * preloaded wait thirty seconds for a navigation to the same path and query from the page shown, which takes them
 * unless it carries `data`, is forced or matches other routes; a preload that failed is called again by the
 * navigation, which shows its error. Nothing is loaded for a path the server answers (`withServerPaths()`), on a server
 * nor before the router starts, nor while the reader asks to save data or the connection is as slow as 2G, where
 * `navigator.connection` tells it (in Chromium).
 *
 * @param router - The router of the document.
 * @param target - Where the navigation would go: a target as `router.navigate` takes it, or an `URL` (the `href` of a
 *   link, base included).
 * @param options - What else to load.
 * @returns A promise fulfilled once everything is loaded, or failed to: it never rejects, the navigation reporting
 *   what a prefetch could not load.
 *
 * @example
 * ```ts
 * // the code of the checkout once the cart holds something, its values when the reader reaches the button
 * this.effect(() => this.cart.items().length && prefetch(this.router, '/checkout'));
 * onReach() { prefetch(this.router, '/checkout', { preloads: true }); }
 * ```
 */
export function prefetch<const Target extends ProposedTarget>(router: Router, target: RouteTarget<Target> | URL, options?: PrefetchOptions): Promise<void> {
  if (isConnectionSparing()) {
    return Promise.resolve();
  }

  // a target out of the application throws: a prefetch tells nothing, the navigation will
  // nor does it make what calls it (an effect) depend on what the router and the preloads read
  return new Promise<unknown>(resolve => resolve(Signal.subtle.untrack(() => router[PREFETCH](target, !!options?.preloads)))).then(nothing, nothing);
}

/**
 * Tells whether the connection is better left to what the page needs now: the reader asks to save data, or it is measured
 * as slow as 2G (a slow Wi-Fi too). Read at each call, since it changes.
 *
 * @returns Whether it is, `false` where the browser does not tell.
 */
function isConnectionSparing(): boolean {
  const { connection } = navigator as { readonly connection?: { readonly effectiveType?: string; readonly saveData?: boolean } };
  return !!connection?.saveData || /2g/.test(connection?.effectiveType ?? '');
}

/**
 * Answers nothing, whatever it is given.
 */
function nothing(): void {}
