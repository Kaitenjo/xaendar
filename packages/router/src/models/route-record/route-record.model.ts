import type { CanActivate, CanDeactivate, CanMatch } from '../../types/guard.type';
import type { Preload } from '../../types/preload.type';
import type { Route } from '../../types/route.type';
import { SERVER } from '../../utils/build-flags/build-flags.utils';
import { encodePath } from '../../utils/match/match.utils';

/**
 * The guards or the preloads of a route declaring none: one array shared by every record.
 */
const NONE: readonly never[] = /* @__PURE__ */ Object.freeze([]);

/**
 * The records of the tables the server renders, by table.
 */
const RECORDS = /* @__PURE__ */ new WeakMap<readonly Route[], readonly RouteRecord[]>();

/**
 * A route of the table as the router matches it: its segments split once, its nested routes, and the class of its
 * element once known. One per route, created by `compileRoutes` once per router, never per navigation, and on the server
 * once for all the requests (see {@link recordsOf}): it holds nothing of a page.
 */
export class RouteRecord {
  /**
   * The route as the table gives it.
   */
  public readonly route: Route;
  /**
   * The segments of its path, none for `''`, the static ones written as the browser encodes them in a path.
   */
  public readonly segments: readonly string[];
  /**
   * The records of its nested routes.
   */
  public readonly children: readonly RouteRecord[];
  /**
   * The record of the route it is nested in, `undefined` at the top of the table.
   */
  public readonly parent: RouteRecord | undefined;
  /**
   * Its `canMatch` guards, none when it declares none.
   */
  public readonly canMatch: readonly CanMatch[];
  /**
   * Its `canActivate` guards, none when it declares none.
   */
  public readonly canActivate: readonly CanActivate[];
  /**
   * Its `canDeactivate` guards, none when it declares none.
   */
  public readonly canDeactivate: readonly CanDeactivate[];
  /**
   * Its preloads, as pairs of a key and the function loading its value, none when it declares none.
   */
  public readonly preload: readonly (readonly [string, Preload])[];
  /**
   * The path it redirects to, `undefined` for a route showing an element.
   */
  public readonly redirectTo: string | undefined;
  /**
   * Whether it, or a route nested in it, has a guard, a preload or redirects: a table where none has keeps the
   * navigations free of any guarding.
   */
  public readonly guarded: boolean;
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
   * @param parent - The record of the route it is nested in.
   */
  constructor(route: Route, parent?: RouteRecord) {
    this.route = route;
    this.parent = parent;
    this.segments = route.path.split('/').filter(Boolean).map(segment => segment.charCodeAt(0) === 58 /* : */ ? segment : encodePath(segment));
    this.children = route.children ? compileRoutes(route.children, this) : NONE;
    this.component = route.component;
    this.canMatch = route.canMatch ?? NONE;
    this.canActivate = route.canActivate ?? NONE;
    this.canDeactivate = route.canDeactivate ?? NONE;
    this.preload = route.preload ? Object.entries(route.preload) : NONE;
    this.redirectTo = route.redirectTo;
    this.guarded = this.redirectTo !== undefined
      || !!(this.canMatch.length || this.canActivate.length || this.canDeactivate.length || this.preload.length)
      || this.children.some(child => child.guarded);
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
 * @param parent - The record of the route they are nested in.
 * @returns Their records, in the same order.
 */
export function compileRoutes(routes: readonly Route[], parent?: RouteRecord): readonly RouteRecord[] {
  return routes.map(route => new RouteRecord(route, parent));
}

/**
 * Gives a router the records of its table. On the server, which makes a router for each request, they are created once
 * for all of them: the cost of a page does not grow with the routes of the site. Where there is a document each router
 * has its own, so that a spec starts from a table with no lazy route loaded.
 *
 * @param routes - The table.
 * @returns The records of its routes.
 */
export function recordsOf(routes: readonly Route[]): readonly RouteRecord[] {
  if (!SERVER || typeof document !== 'undefined') {
    return compileRoutes(routes);
  }

  let records = RECORDS.get(routes);
  if (!records) {
    records = compileRoutes(routes);
    RECORDS.set(routes, records);
  }

  return records;
}
