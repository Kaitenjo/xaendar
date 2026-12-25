import { DROP, type Router } from '../../models/router/router.model';

/**
 * Forgets every page `withKeepAlive()` keeps, so that the next navigation to their routes creates them again. Call it
 * after a logout, once the page shown is no longer one of the previous user: the page shown is not forgotten, and is
 * kept when it is left.
 *
 * @param router - The router.
 * @example
 * ```ts
 * await router.navigate('/login');
 * dropKeptPages(router);
 * ```
 */
export function dropKeptPages(router: Router): void {
  router[DROP]?.();
}
