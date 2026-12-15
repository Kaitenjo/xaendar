import type { Route } from '../../types/route.type';

/**
 * A route of the table as the router matches it: its segments split once, its nested routes, and the class of its
 * element once known. One per route, created by `compileRoutes` once per router, never per navigation.
 */
export class RouteRecord {
  /**
   * The route as the table gives it.
   */
  public readonly route: Route;
  /**
   * The segments of its path, none for `''`.
   */
  public readonly segments: readonly string[];
  /**
   * The records of its nested routes.
   */
  public readonly children: readonly RouteRecord[];
  /**
   * The class of its element: the route's `component`, or the one its `load` gave, `undefined` until then and for a
   * route showing no element.
   */
  public component: CustomElementConstructor | undefined;
  /**
   * The loading of the class while it runs, shared by the navigations matching the route meanwhile.
   */
  private _loading: Promise<void> | undefined;

  /**
   * Creates the record of a route and of its nested routes.
   *
   * @param route - The route.
   */
  constructor(route: Route) {
    this.route = route;
    this.segments = route.path.split('/').filter(Boolean);
    this.children = route.children ? compileRoutes(route.children) : [];
    this.component = route.component;
  }

  /**
   * Whether the route shows an element, in the outlet of its depth.
   *
   * @returns `true` with a `component` or a `load`.
   */
  public get renders(): boolean {
    return !!(this.route.component || this.route.load);
  }

  /**
   * Loads the class of the element when the route has a `load` not run yet.
   *
   * @returns A promise fulfilled once the class is in `component`, `undefined` when it is already.
   */
  public load(): Promise<void> | undefined {
    if (this.component || !this.route.load) {
      return undefined;
    }

    return this._loading ??= this.route.load().then(
      component => {
        this.component = component;
      },
      error => {
        // a later navigation tries again
        this._loading = undefined;
        throw error;
      }
    );
  }
}

/**
 * Creates the records of a list of routes.
 *
 * @param routes - The routes.
 * @returns Their records, in the same order.
 */
export function compileRoutes(routes: readonly Route[]): readonly RouteRecord[] {
  return routes.map(route => new RouteRecord(route));
}
