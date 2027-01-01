import type { RouteParams } from './route-path.type';

/**
 * What the `title` function of a route, or the one of an error page, reads: the parameters and the query of the URL
 * shown, and the values its routes preloaded, merged as `router.preloaded()` gives them.
 *
 * @template Path - The path of the route from the root, which types `params`; any path by default.
 */
export type TitleContext<Path extends string = string> = {
  /**
   * The parameters of the route declaring the title and of the routes above it, decoded; for an error page, all the
   * ones of the route that failed, as `router.params()` gives them.
   */
  readonly params: RouteParams<Path>;
  /**
   * The query parameters, the first value of a repeated one.
   */
  readonly query: Readonly<Record<string, string>>;
  /**
   * The values the routes matched preloaded, by key, the innermost route winning.
   */
  readonly preloaded: Readonly<Record<string, unknown>>;
  /**
   * What the guard, the preload or the loading threw, for the title of an error page: it may be anything, told apart
   * with `isNotFound(error)`. `undefined` in the `title` of a route.
   */
  readonly error?: unknown;
};

/**
 * The `title` or `errorTitle` function of a route, or the one given to `withErrorComponent()`.
 *
 * N.B. Deliberate: a method, so that a function typed for the path of its route is accepted in the routes (the
 * parameters of methods are bivariant).
 *
 * @template Path - The path of the route from the root, which types `params`; any path by default.
 *
 * @example
 * ```ts
 * const USER = 'users/:id';
 * const title: RouteTitle<typeof USER> = ({ params }) => `User ${params.id}`;
 * ```
 */
export type RouteTitle<Path extends string = string> = {
  bivariance(context: TitleContext<Path>): string;
}['bivariance'];
