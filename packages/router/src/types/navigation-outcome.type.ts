/**
 * How a navigation `router.navigate` asked for ended:
 * - `done`: the router shows the target;
 * - `same-url`: refused, the target being the current URL (see the `force` option);
 * - `cancelled`: another navigation started meanwhile, or the navigation was prevented.
 */
export type NavigationOutcome = 'done' | 'same-url' | 'cancelled';
