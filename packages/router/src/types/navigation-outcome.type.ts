/**
 * How a navigation `router.navigate` asked for ended:
 * - `done`: the router shows the target;
 * - `same-url`: refused, the target being the current URL (see the `force` option), without a fragment to go to again: a
 *   navigation in progress to another one stops;
 * - `cancelled`: another navigation started meanwhile, or the navigation was prevented;
 * - `blocked`: a guard refused it;
 * - `redirected`: a guard or a `redirectTo` sent it to another URL, which the router shows (`router.url()`);
 * - `error`: a guard, a preload or the loading of a route threw, and the router shows the `errorComponent` in its place
 *   (`router.error()`).
 */
export type NavigationOutcome = 'done' | 'same-url' | 'cancelled' | 'blocked' | 'redirected' | 'error';
