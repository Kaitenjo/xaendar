/**
 * A route of the table `provideRouter` takes: the segments of the path it matches, the element its outlet shows and the
 * routes nested in it, shown by an outlet in that element.
 *
 * @example
 * ```ts
 * const routes = defineRoutes([
 *   { path: '', component: HomePage },
 *   { path: 'users/:id', load: () => import('./user.page').then(module => module.UserPage) },
 *   { path: 'admin', component: AdminLayout, children: [{ path: 'logs', component: LogsPage }] },
 *   { path: '**', component: NotFoundPage }
 * ]);
 * ```
 */
export type Route = {
  /**
   * The segments matched, separated by `/`, relative to the parent route: `''` for none, `:name` for a parameter
   * (decoded in `router.params()`), `**` for every segment left (a not-found route, last of its list).
   */
  readonly path: string;
  /**
   * The class of the element the outlet creates for the route, a custom element already defined.
   */
  readonly component?: CustomElementConstructor;
  /**
   * Loads the class of the element, once, the first time a navigation matches the route: the navigation ends once it
   * is loaded, so the outlet shows the previous page meanwhile.
   */
  readonly load?: () => Promise<CustomElementConstructor>;
  /**
   * The routes nested in this one, matched by the segments following its own and shown by an outlet in its element.
   */
  readonly children?: readonly Route[];
};
