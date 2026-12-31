import { compileRoutes, type RouteRecord } from '../../models/route-record/route-record.model';
import type { Router } from '../../models/router/router.model';
import type { RouterFeature } from '../../types/router-feature.type';
import { matchRoutes } from '../../utils/match/match.utils';

/**
 * Extends the router with the paths left to the server.
 *
 * @param Base - The router to extend.
 * @returns The router leaving those paths to the browser.
 */
function leaving(Base: typeof Router): typeof Router {
  return class LeavingRouter extends Base {
    /**
     * The paths left to the server, compiled as routes at the first navigation.
     */
    private _serverPaths: readonly RouteRecord[] | undefined;

    protected override _leftToServer(path: string): boolean {
      const records = this._serverPaths ??= compileRoutes(this._options.serverPaths!.map(pattern => ({ path: pattern })));
      return matchRoutes(records, path).records.length > 0;
    }
  };
}

/**
 * Leaves to the server the paths of the application it answers itself: a logout, the callback of an identity
 * provider, a file it writes, an API. A link, `router.navigate` or a redirect to one of them loads it as a document, as
 * a link out of the application does, instead of showing the page of the route `**`. Each path is written as the `path`
 * of a route, from the root of the application and matched whole: static segments, `:name` for any one segment, `**` for
 * every segment left.
 *
 * @param paths - The paths the server answers.
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withServerPaths('logout', 'auth/**', 'reports/:id/export'));
 */
export function withServerPaths(...paths: readonly string[]): RouterFeature {
  return { order: 6, extend: leaving, options: { serverPaths: paths } };
}
