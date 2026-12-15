import type { GuardContext, MaybeAsync } from './guard.type';

/**
 * Loads a value a route shows, before the navigation shows it: called with the navigation, as a guard is, and read by
 * the page with `router.preloaded()` under the key it is declared with.
 *
 * @example
 * ```ts
 * const user: Preload<User> = ({ params, inject, signal }) => inject(Api).getUser(params.id, { signal });
 * ```
 */
export type Preload<Value = unknown> = (context: GuardContext) => MaybeAsync<Value>;

/**
 * The values a route loads before it is shown, by the key `router.preloaded()` gives each under.
 */
export type Preloads = Readonly<Record<string, Preload>>;
