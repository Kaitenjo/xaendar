/**
 * The options of the router, given to `provideRouter` after the routes.
 */
export type RouterOptions = {
  /**
   * The element shown when a guard, a preload or a loading throws for a route declaring no `errorComponent`, nor any
   * of its parents: without it, the navigation fails (`navigate` rejects, a link reports the error).
   */
  readonly errorComponent?: CustomElementConstructor;
};
