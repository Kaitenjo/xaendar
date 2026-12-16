/**
 * The data a route carries for the application (`meta`), which the router never reads: empty, completed by declaration
 * merging so that every route checks its `meta`, and read from `router.matches()` (breadcrumbs, roles, layouts).
 *
 * @example
 * ```ts
 * declare module '@xaendar/router' {
 *   interface RouteMeta {
 *     readonly breadcrumb?: string;
 *     readonly roles?: readonly string[];
 *   }
 * }
 *
 * const crumbs = router.matches().map(route => route.meta?.breadcrumb).filter(Boolean);
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- completed by the applications
export interface RouteMeta {}
