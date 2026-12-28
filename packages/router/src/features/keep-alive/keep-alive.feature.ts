import type { RouteRecord } from '../../models/route-record/route-record.model';
import { DROP, type KeepingOutlet, type Router, SWAP, SWEEP } from '../../models/router/router.model';
import type { RouteMatch } from '../../types/route-match.type';
import type { RouterFeature } from '../../types/router-feature.type';

/**
 * The most pages kept when `withKeepAlive()` is given no `max`.
 */
const DEFAULT_MAX = 10;

/**
 * The attribute of a component the server rendered that still waits for the trigger of its hydration (`@xaendar/core`
 * removes it then): it has no state to keep, and taken out of the page it stops waiting.
 *
 * N.B. Deliberate: the name written here (see `_HYDRATE_ATTRIBUTE` of core), so that the router never imports core.
 */
const WAITS_FOR_HYDRATION = 'data-xd-hydrate';

/**
 * The key of the method of a component of `@xaendar/core` destroying it while it is suspended (see its `_DISCARD_KEY`).
 */
const DISCARD: unique symbol = /* @__PURE__ */ Symbol.for('xaendar.discard');

/**
 * An element that may be a component of `@xaendar/core`.
 */
type Discardable = Element & { [DISCARD]?(): boolean };

/**
 * What a route was last shown with.
 */
type Shown = {
  /**
   * The values of the parameters of its path and of the routes above it (see {@link paramsKey}).
   */
  readonly key: string;
  /**
   * The records matched with it, whose injectors its page reads.
   */
  readonly records: readonly RouteRecord[];
};

/**
 * A page kept out of the document.
 */
type Kept = Shown & {
  /**
   * The outlet that showed it.
   */
  readonly outlet: KeepingOutlet;
  /**
   * The record of its route.
   */
  readonly record: RouteRecord;
  /**
   * Its element.
   */
  readonly element: HTMLElement;
  /**
   * The scroll the browser forgets as the page leaves the document: the elements scrolled, their `scrollLeft` and
   * their `scrollTop`.
   */
  readonly scrolled: readonly (readonly [Element, number, number])[];
  /**
   * The outlets inside it.
   */
  readonly outlets: readonly KeepingOutlet[];
};

/**
 * Writes the values of the parameters of a route and of the routes above it: a page is shown again for the same ones
 * only.
 *
 * @param record - The record of the route.
 * @param params - The parameters matched.
 * @returns The values, as one string.
 */
function paramsKey(record: RouteRecord, params: RouteMatch['params']): string {
  const values: (string | undefined)[] = [];
  for (let one: RouteRecord | undefined = record; one; one = one.parent) {
    // a static segment names no parameter: it adds nothing that tells two pages apart
    values.push(...one.segments.map(segment => params[segment.replace(/^:/, '')]));
  }

  return JSON.stringify(values);
}

/**
 * Calls a function with every element below a node, through the open shadow roots.
 *
 * @param root - The node.
 * @param visit - The function.
 */
function walk(root: ParentNode, visit: (element: Element) => void): void {
  for (const element of root.querySelectorAll('*')) {
    visit(element);
    if (element.shadowRoot) {
      walk(element.shadowRoot, visit);
    }
  }
}

/**
 * Destroys a page kept, along with the components inside it: out of the document, nothing else tells them.
 *
 * @param page - The page.
 */
function discard({ element }: Kept): void {
  const destroy = (one: Discardable): void => {
    one[DISCARD]?.();
  };
  destroy(element);
  walk(element, destroy);
  if (element.shadowRoot) {
    walk(element.shadowRoot, destroy);
  }
}

/**
 * Extends the router with the pages kept out of the document, for the routes declaring `keepAlive`.
 *
 * @param Base - The router to extend.
 * @returns The router keeping them.
 */
function keeping(Base: typeof Router): typeof Router {
  return class KeepingRouter extends Base {
    /**
     * The pages kept, the one left the longest ago first.
     */
    private readonly _pages = new Set<Kept>();
    /**
     * What each route declaring `keepAlive` was last shown with: an outlet updates once the state holds the next page.
     */
    private readonly _shown = new Map<RouteRecord, Shown>();

    /**
     * Takes out of the document the page an outlet leaves, when its route declares `keepAlive`, and gives back the one
     * kept for the route it shows now.
     *
     * The page leaves with the DOM APIs, not as a removal of the framework: its components are suspended (their
     * `onDisconnect`) rather than destroyed.
     *
     * @param outlet - The outlet, whose element is still the one it leaves.
     * @param left - The record of the route it leaves, `undefined` for none or an error page.
     * @param shown - The record of the route it shows, `undefined` for none or an error page.
     * @param forced - Whether the navigation creates the elements again.
     * @returns The element of the page kept, `undefined` to create one.
     */
    public override [SWAP](outlet: KeepingOutlet, left: RouteRecord | undefined, shown: RouteRecord | undefined, forced: boolean): HTMLElement | undefined {
      let page: Kept | undefined;
      for (const one of this._pages) {
        if (one.outlet === outlet && one.record === shown) {
          page = one;
          this._pages.delete(one);
        }
      }

      if (page && (forced || page.key !== paramsKey(page.record, this._state.get().match.params))) {
        discard(page);
        page = undefined;
      }

      const element = outlet.firstElementChild as HTMLElement | null;
      if (left?.route.keepAlive && left !== shown && element && !element.hasAttribute(WAITS_FOR_HYDRATION)) {
        this._keep(outlet, left, element);
      }

      if (!page) {
        return undefined;
      }

      const { element: kept, outlets, scrolled } = page;
      for (const inner of outlets) {
        // the navigations with `force` it missed were about other pages
        inner.reloads = outlet.reloads;
      }

      // once the outlet inserted it: an element out of the document does not scroll
      queueMicrotask(() => {
        for (const [one, scrollLeft, scrollTop] of scrolled) {
          one.scrollLeft = scrollLeft;
          one.scrollTop = scrollTop;
        }
      });

      return kept;
    }

    /**
     * Destroys the pages kept, then disposes of the values of their routes.
     */
    public override [DROP](): void {
      this._discardAll();
      this._prune?.();
    }

    /**
     * Destroys, once the code running is done, the pages an outlet leaving the document kept: one only moved, or inside
     * a page kept, is found again by then.
     */
    public override [SWEEP](): void {
      queueMicrotask(() => this._sweep());
    }

    /**
     * Notes what the page left was shown with, then forgets the pages no outlet can show again.
     */
    protected override _apply(...shown: Parameters<Router['_apply']>): void {
      const { records, params } = this._state.get().match;
      for (const record of records) {
        if (record.route.keepAlive) {
          this._shown.set(record, { key: paramsKey(record, params), records });
        }
      }

      super._apply(...shown);
      // after the outlets, whose update the state just queued
      this[SWEEP]();
    }

    /**
     * Whether a page kept reads the values of a route: `withRouteProviders()` disposes of them otherwise.
     *
     * @param record - The record of the route.
     * @returns Whether one does.
     */
    protected override _holds(record: RouteRecord): boolean {
      return [...this._pages].some(({ records }) => records.includes(record));
    }

    public override [Symbol.dispose](): void {
      this._discardAll();
      super[Symbol.dispose]();
    }

    /**
     * Destroys every page kept.
     */
    private _discardAll(): void {
      const pages = [...this._pages];
      this._pages.clear();
      pages.forEach(discard);
    }

    /**
     * Keeps a page, destroying the one left the longest ago past the most kept.
     *
     * @param outlet - The outlet leaving it.
     * @param record - The record of its route.
     * @param element - Its element.
     */
    private _keep(outlet: KeepingOutlet, record: RouteRecord, element: HTMLElement): void {
      const scrolled: [Element, number, number][] = [];
      const outlets: KeepingOutlet[] = [];
      // the parent as the root: the element itself, which may scroll, is visited with what it holds
      walk(outlet, one => {
        const { scrollLeft, scrollTop } = one;
        if (scrollLeft || scrollTop) {
          scrolled.push([one, scrollLeft, scrollTop]);
        }

        if (one.localName === outlet.localName) {
          outlets.push(one as KeepingOutlet);
        }
      });
      element.remove();
      this._pages.add({ ...this._shown.get(record)!, outlet, record, element, scrolled, outlets });
      if (this._pages.size > this._options.maxKept!) {
        const oldest = this._pages.values().next().value!;
        this._pages.delete(oldest);
        discard(oldest);
      }
    }

    /**
     * Destroys the pages whose outlet is gone: destroyed with the page holding it, or inside a page forgotten.
     */
    private _sweep(): void {
      for (const page of this._pages) {
        if (!this._reachable(page)) {
          this._pages.delete(page);
          discard(page);
        }
      }
    }

    /**
     * Whether the outlet of a page kept is in the document, or in another page kept whose own outlet is reachable.
     *
     * @param page - The page.
     * @returns Whether it is.
     */
    private _reachable({ outlet }: Kept): boolean {
      if (outlet.isConnected) {
        return true;
      }

      // N.B. Deliberate: up through the shadow roots by hand, `getRootNode({ composed: true })` stopping at the first
      // one in happy-dom
      let root = outlet.getRootNode();
      while (root instanceof ShadowRoot) {
        root = root.host.getRootNode();
      }

      return [...this._pages].some(one => one.element === root && this._reachable(one));
    }
  };
}

/**
 * Keeps the pages of the routes declaring `keepAlive` when a navigation leaves them, instead of destroying them: their
 * element leaves the document with its state (signals, fields, the scroll of its inner elements) and is shown again by
 * the next navigation to the route, whether from a link or back in the history.
 *
 * A page kept is suspended: its components run `onDisconnect` as they leave and `onConnect` as they return, their
 * effects stop meanwhile, then run again when a signal they read changed. The guards and the preloads of the route run as
 * for any navigation. It is shown again for the same parameters of the path only (`/users/1` is not the page of
 * `/users/2`), and never by a navigation with `force`: the page is then created again. With `withRouteProviders()`, the
 * values of the route live as long as its page is kept.
 *
 * A page kept no longer (past `max`, by `dropKeptPages()`, created again, its outlet gone with the component holding
 * it) is destroyed: its components run `onDestroy`.
 *
 * @param options - `max`: the most pages kept, 10 by default; past it, the one left the longest ago is destroyed.
 * @returns The feature, for `provideRouter`.
 * @example
 * ```ts
 * provideRouter([
 *   { path: 'products', component: ProductsPage, keepAlive: true },
 *   { path: 'products/:id', component: ProductPage }
 * ], withKeepAlive({ max: 5 }));
 * ```
 */
export function withKeepAlive(options?: { readonly max?: number }): RouterFeature {
  return { order: 11, extend: keeping, options: { maxKept: options?.max ?? DEFAULT_MAX } };
}
