import type { RouteRecord } from '../../models/route-record/route-record.model';
import type { Route } from '../../types/route.type';
import type { RouteInfo } from './route-info.type';

/**
 * The table of routes an application registers (`Register`), read from its types.
 */
export type RouteTable = {
  /**
   * The routes, compiled as the router compiles its table, so that a target is matched as the router matches it: only their
   * paths and their nesting, a computed path taking the rest of any path.
   */
  readonly records: readonly RouteRecord[];
  /**
   * What the types tell of each route, by the route of its record, each one before the ones nested in it.
   */
  readonly infos: ReadonlyMap<Route, RouteInfo>;
};
