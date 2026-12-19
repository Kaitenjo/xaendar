import { SHOWN, type Router } from '../../models/router/router.model';
import type { Route } from '../../types/route.type';

/**
 * A route of the page shown, with what its level of the URL gives: see {@link matchedRoutes}.
 */
export type MatchedRoute = {
  /**
   * The route, as written in the table.
   */
  readonly route: Route;
  /**
   * The path down to the route, from the root of the application, as the URL writes it: what a link to that level
   * takes (`router.href(path)`, the `to` of `@@routerLink`). The one of its parent for a route without segment.
   */
  readonly path: string;
  /**
   * The parameters of the route and of the routes above it, decoded.
   */
  readonly params: Readonly<Record<string, string>>;
  /**
   * The values the route itself preloaded, by key: none without `preload`.
   */
  readonly preloaded: Readonly<Record<string, unknown>>;
  /**
   * The title the route declares, the one a function gives from the parameters and the values down to it:
   * `undefined` for a route without `title`.
   */
  readonly title: string | undefined;
};

/**
 * The values of a route preloading nothing.
 */
const NONE: Readonly<Record<string, unknown>> = /* @__PURE__ */ Object.freeze({});

/**
 * Lists the routes of the page shown, outermost first, each with what its own level gives: the path down to it, its
 * parameters, the values it preloaded and its title. `router.matches()` gives the routes alone and `router.title()`,
 * `router.preloaded()` and `router.params()` what the whole page gives; this is what a breadcrumb, a row of tabs or a
 * menu of sections reads, one entry per level.
 *
 * It reads the state of the router: a binding or a computed calling it runs again with each navigation, and gets a
 * new list. While an error page is shown, the routes down to the one showing it.
 *
 * @param router - The router of the document.
 * @returns The routes matched, empty when none matches and before the first navigation.
 *
 * @example
 * ```ts
 * // template: @for (crumb of crumbs; track crumb.path) { <a @@routerLink(to="{crumb.path}")>{crumb.title}</a> }
 * get crumbs() { return matchedRoutes(this.router).filter(level => level.title !== undefined); }
 * ```
 */
export function matchedRoutes(router: Router): readonly MatchedRoute[] {
  const { path, match, preloads } = router[SHOWN]();
  const segments = path.split('/').filter(Boolean);
  let taken = 0;
  let names: string[] = [];
  let merged = NONE;
  return match.records.map(record => {
    const { route } = record;
    for (const segment of record.segments) {
      // the rest of the path for `**`
      taken = segment === '**' ? segments.length : taken + 1;
      if (segment.charCodeAt(0) === 58 /* : */) {
        names = [...names, segment.slice(1)];
      } else if (segment === '**') {
        names = [...names, segment];
      }
    }

    // no prototype, as `router.params()`: a parameter named as a member of `Object.prototype` is a value
    const params = Object.create(null) as Record<string, string>;
    for (const name of names) {
      params[name] = match.params[name];
    }

    const preloaded = preloads.get(record) ?? NONE;
    if (preloaded !== NONE) {
      merged = { ...merged, ...preloaded };
    }

    const { title } = route;
    return {
      route,
      path: `/${segments.slice(0, taken).join('/')}`,
      params,
      preloaded,
      title: typeof title === 'function' ? title({ params, query: router.query(), preloaded: merged }) : title
    };
  });
}
