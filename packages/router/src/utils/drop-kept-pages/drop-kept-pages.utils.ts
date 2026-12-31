import { DROP, type Router } from '../../models/router/router.model';

/**
 * Destroys every page `withKeepAlive()` keeps, so that the next navigation to their routes creates them again. Call it
 * after a logout, once the page shown is no longer one of the previous user: the page shown is not destroyed, and is
 * kept when it is left. An effect calling it does not follow the signals the pages read as they are destroyed.
 *
 * @param router - The router.
 * @example
 * ```ts
 * await router.navigate('/login');
 * dropKeptPages(router);
 * ```
 */
export function dropKeptPages(router: Router): void {
  Signal.subtle.untrack(() => router[DROP]?.());
}
