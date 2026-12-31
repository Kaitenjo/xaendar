import type { GuardContext, MaybeAsync } from './guard.type';

/**
 * Loads a value a route shows, before the navigation shows it: called with the navigation, as a guard is, and read by
 * the page with `router.preloaded()` under the key it is declared with.
 *
 * The preloads of every route matched are called at once. One needing what a route above it preloads asks for it
 * with its second argument, `parent()`: a promise of the values of the routes above, merged by key as
 * `router.preloaded()` merges them (the ones kept from the page shown included), rejected with what one of them threw.
 * Call it as late as the preload can: what comes before the `await` runs along with the routes above.
 *
 * @example
 * ```ts
 * const user: Preload<User, 'users/:id'> = ({ params, inject, signal }) => inject(Api).getUser(params.id, { signal });
 * // on a nested route: the posts of the team the route above loaded with the user
 * const posts: Preload<Post[]> = async ({ inject, signal }, parent) => {
 *   const { user } = await parent() as { user: User };
 *   return inject(Api).getPosts(user.teamId, { signal });
 * };
 * // the path typing the parameters, from the root, written once for the table of routes too
 * const USER = 'users/:id';
 * const profile: Preload<User, typeof USER> = ({ params, inject }) => inject(Api).getUser(params.id);
 * ```
 *
 * N.B. Deliberate: a method, so that a preload typed for the path of its route is accepted in the routes (the
 * parameters of methods are bivariant).
 *
 * @template Value - The value it loads.
 * @template Path - The path of the route from the root, which types `params`; any path by default.
 */
export type Preload<Value = unknown, Path extends string = string> = {
  bivariance(context: GuardContext<Path>, parent: () => Promise<Readonly<Record<string, unknown>>>): MaybeAsync<Value>;
}['bivariance'];

/**
 * The values a route loads before it is shown, by the key `router.preloaded()` gives each under.
 */
export type Preloads = Readonly<Record<string, Preload>>;
