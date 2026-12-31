import { inject } from '@xaendar/di';
import type { RouteRecord } from '../../models/route-record/route-record.model';
import { ANCHOR, ELEMENTS, ErrorView, PENDING, PROVIDE, RELOADS, Router, SWAP, SWEEP, UPDATES, VIEWS } from '../../models/router/router.model';
import { HYDRATION, SERVER } from '../../utils/build-flags/build-flags.utils';

/**
 * The tag of the outlet, `defineRouterOutlet` defines.
 */
export const ROUTER_OUTLET_TAG = 'xd-router-outlet';

/**
 * The key of the property of `globalThis` counting the removals run as the framework does, which `@xaendar/core` reads
 * (its `_EXTERNAL_REMOVALS_KEY`): a component the outlet removes is destroyed, not suspended.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that the router never imports core.
 */
const REMOVALS: unique symbol = /* @__PURE__ */ Symbol.for('xaendar.removals');

/**
 * The key of the method `@xaendar/ssr` calls on a custom element of another library it renders, giving the class of the
 * element to write inside it: the outlet gives the one of its route.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that the router never imports ssr.
 */
const SERVER_CONTENT: unique symbol = /* @__PURE__ */ Symbol.for('xaendar.serverContent');

/**
 * The key of the method of a component of `@xaendar/core` the server rendered inside the outlet, starting its
 * hydration: the outlet calls it once it adopts the element (see `_HYDRATE_KEY` of core).
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that the router never imports core.
 */
const HYDRATE: unique symbol = /* @__PURE__ */ Symbol.for('xaendar.hydrate');

/**
 * An element the server rendered, which may start its hydration.
 */
type Hydratable = { [HYDRATE]?: () => void };

/**
 * An outlet as `@xaendar/ssr` renders it.
 */
type ServerOutlet = RouterOutlet & { [SERVER_CONTENT]?: () => CustomElementConstructor | undefined };

/**
 * The view of the outlet while the router has shown no navigation: it keeps its children, the page of the server.
 */
const WAITING = null;

/**
 * The `nodeType` of a document fragment, a shadow root included.
 */
const SHADOW_ROOT = 11;

/**
 * `globalThis` as the outlet counts its removals on it.
 */
type RemovalsHost = { [REMOVALS]?: number };

/**
 * A node as the outlet walks up from it: one of the browser, or of the DOM of the server.
 */
type TreeNode = { readonly nodeType?: number; readonly parentNode?: TreeNode | null; readonly host?: TreeNode | null };

/**
 * Finds the outlet holding an outlet, through the shadow roots: the closest one above it.
 *
 * N.B. Deliberate: a walk up the tree rather than a value each outlet would provide, which costs the application the
 * providers of a class (`@Provide`) for one lookup per connection. The parent is read through the accessor of `Node`
 * where there is one: a control named `parentNode` shadows the parent of its form, and the walk would turn for good
 * between the two. The host is read on a shadow root only: a document gives the element of the page named `host`
 * (`<img name="host">`), from which the walk would come back to it for good.
 *
 * @param outlet - The outlet.
 * @returns The outlet above it, `undefined` for the outermost.
 */
function outletAbove(outlet: RouterOutlet): RouterOutlet | undefined {
  const read = typeof Node === 'function' ? Object.getOwnPropertyDescriptor(Node.prototype, 'parentNode')?.get : undefined;
  let node: TreeNode | null | undefined = outlet;
  do {
    // the host of a shadow root only: a document has none, and would give the element of the page named `host`
    node = (read ? read.call(node) as TreeNode | null : node.parentNode) ?? (node.nodeType === SHADOW_ROOT ? node.host : null);
  } while (node && !(node instanceof RouterOutlet));

  return node as RouterOutlet | undefined ?? undefined;
}

/**
 * Shows the element of the route of its depth: the outlet of an application shows the outermost route matched, an
 * outlet inside that element the route nested in it, and so on. It keeps its element while the route stays the same,
 * whatever the query, the fragment, the parameters or the data, and creates it again for another route or a navigation
 * with `force`. When a guard, a preload or the loading of its route (or of a route nested in it) throws, it shows the
 * `errorComponent` of the route instead. The element it replaces is destroyed, as a removal of the framework destroys
 * components, unless `withKeepAlive()` keeps it.
 *
 * Rendered on the server by `@xaendar/ssr`, it holds the element of its route; in the browser it keeps it until the
 * router shows its first navigation, then adopts it when it is the element of the same route, starting its hydration,
 * or replaces it.
 *
 * A plain custom element, independent of `@xaendar/core`: declare it in the `customElements` of `xaendar.json` to use
 * it in a template, and define it once with `defineRouterOutlet()`.
 */
export class RouterOutlet extends HTMLElement {
  /**
   * Its depth among the outlets holding it, `0` for the outermost.
   */
  public depth = 0;
  /**
   * The count of the navigations creating the elements again when it showed its element, `-1` before the first.
   *
   * @internal
   */
  public reloads = -1;
  /**
   * The router, once connected.
   */
  private _router: Router | undefined;
  /**
   * The record of the route whose element it shows, or the error page shown in its place, `undefined` for none.
   */
  private _record: RouteRecord | ErrorView | undefined;
  /**
   * Watches the route of its depth while connected.
   */
  private _watcher: Signal.subtle.Watcher | undefined;
  /**
   * The closest outlet above it, `undefined` for the outermost and until it connects.
   */
  private _above: RouterOutlet | undefined;
  /**
   * The record of the route of its depth, or the error page shown in its place, while connected: it reads the count of
   * the navigations creating the elements again too, so that the watcher hears both with one computation.
   */
  private _view: Signal.Computed<RouteRecord | ErrorView | typeof WAITING | undefined> | undefined;
  /**
   * Updates the outlets above it, then itself unless it left the document with the page of one of them: whatever the
   * order the watchers were notified in, a page left keeps what its outlets show.
   */
  private readonly _updateFromAbove = (): void => {
    this._above?._updateFromAbove();
    if (this.isConnected && this._view) {
      this._update();
    }
  };

  /**
   * Starts showing the element of its route, untracked: an effect inserting it follows neither the router, which would
   * insert it again at each navigation, nor what the page reads as it is created. Nothing for an outlet that left the
   * page before the browser tells it: inserted with a page, it leaves again when the outlet above shows another route.
   */
  public connectedCallback(): void {
    if (this.isConnected) {
      Signal.subtle.untrack(() => this._connect());
    }
  }

  /**
   * Stops following its route. Its element stays: removed with the DOM APIs, the outlet keeps it suspended and shows
   * it again once inserted, unless the route changed meanwhile. The router no longer holds that element: an outlet
   * removed for good, as one nested in a page left, would keep its whole page alive.
   */
  public disconnectedCallback(): void {
    // a connection that threw (no router), or left out as the outlet was out of the page, left nothing to stop
    if (!this._view) {
      return;
    }

    this._watcher!.unwatch(this._view);
    this._view = undefined;
    // no longer held: an injector of a route above stays the one the lookups below a route of its own stop at only
    // while an outlet in the page holds it
    this._router![PROVIDE]?.(this, undefined);
    const record = this._record;
    if (record && !(record instanceof ErrorView) && this._router![ELEMENTS].get(record) === this.firstElementChild) {
      this._router![ELEMENTS].delete(record);
    }

    this._router![SWEEP]?.();
  }

  /**
   * Finds its depth and the router, then shows the element of its route and follows it.
   */
  private _connect(): void {
    const router = this._router = inject(this, Router);
    const parent = this._above = outletAbove(this);
    const depth = this.depth = parent ? parent.depth + 1 : 0;
    const view = this._view = new Signal.Computed(() => {
      router[RELOADS]();
      return router[PENDING]() ? WAITING : router[VIEWS]()[depth];
    });
    this._watcher ??= new Signal.subtle.Watcher(() => this._queue());
    this._watcher.watch(view);
    // inserted again with the element it kept, it shows it again: the `canDeactivate` guards of its route get it
    const element = this.firstElementChild;
    if (element && this._record && !(this._record instanceof ErrorView)) {
      router[ELEMENTS].set(this._record, element as HTMLElement);
    }

    this._update();
  }

  /**
   * Asks for an update after a change of the route of its depth, the signals being unreadable while they notify: the
   * watcher notifies once until `_update` watches again, so one update is asked for many changes.
   *
   * N.B. The router runs it as soon as the state of a navigation is set: in a microtask, it would come after the ones of
   * the effects notified before it, and the page left would run its bindings with the values of the page shown. The
   * microtask is for what sets the state without a navigation.
   */
  private _queue(): void {
    const updates = this._router![UPDATES];
    updates.add(this._updateFromAbove);
    queueMicrotask(() => {
      if (updates.delete(this._updateFromAbove)) {
        this._updateFromAbove();
      }
    });
  }

  /**
   * Shows the element of the route of its depth when the route or the count of the forced navigations changed, and
   * tells the router which element it shows, for the `canDeactivate` guards.
   */
  private _update(): void {
    const record = this._view!.get();
    const reloads = this._router![RELOADS]();
    this._watcher!.watch();
    if (record === WAITING) {
      return;
    }

    if (record === this._record && reloads === this.reloads) {
      // inserted again with its element: the injector of its route may have been disposed of and created again since
      this._router![PROVIDE]?.(this, record);
      return;
    }

    const elements = this._router![ELEMENTS];
    if (HYDRATION && this.reloads === -1 && record && adoptRendered(this, this._router!, record)) {
      this.reloads = reloads;
      return;
    }

    const left = this._record instanceof ErrorView ? undefined : this._record;
    if (left) {
      elements.delete(left);
    }

    const forced = reloads !== this.reloads;
    this._record = record;
    this.reloads = reloads;
    const kept = this._router![SWAP]?.(this, left, record instanceof ErrorView ? undefined : record, forced);
    const host = globalThis as RemovalsHost;
    host[REMOVALS] = (host[REMOVALS] ?? 0) + 1;
    try {
      this.replaceChildren();
    } finally {
      host[REMOVALS]--;
    }

    // once the element left is destroyed, which still reads the values of its route
    this._router![PROVIDE]?.(this, record);
    if (record?.component) {
      const element = kept ?? new record.component();
      // an error page has no `canDeactivate` guard to give its element to
      if (!(record instanceof ErrorView)) {
        elements.set(record, element);
      }

      this.append(element);
      this._router![ANCHOR]();
    }
  }
}

/**
 * Adopts the element the server rendered as the first one an outlet shows, when it is the only child of the outlet and
 * an element of the route: its hydration starts, nothing is created again.
 *
 * @param outlet - The outlet.
 * @param router - Its router.
 * @param record - The record of the route, or the error page shown in its place.
 * @returns Whether it adopted the element.
 */
function adoptRendered(outlet: RouterOutlet, router: Router, record: RouteRecord | ErrorView): boolean {
  const element = outlet.firstElementChild as (HTMLElement & Hydratable) | null;
  if (!element || outlet.childNodes.length !== 1 || !(element instanceof record.component!)) {
    return false;
  }

  outlet['_record'] = record;
  if (!(record instanceof ErrorView)) {
    router[ELEMENTS].set(record, element);
  }

  router[PROVIDE]?.(outlet, record);
  element[HYDRATE]?.();
  // the browser looked for the fragment in the document only, not in the shadow roots the server rendered
  router[ANCHOR]();
  return true;
}

/**
 * Gives `@xaendar/ssr` the class of the element of the route of an outlet, which the server writes inside it: called on
 * the server, on an outlet the page of the server constructed, its parent set but not connected through
 * `connectedCallback`.
 *
 * N.B. Deliberate: put on the class by `defineRouterOutlet`, as a method of its own would be in the bundle of the browser.
 *
 * @returns The class of the element of the route of its depth, or of the error page shown in its place; `undefined`
 *   for none.
 */
function serverContent(this: RouterOutlet): CustomElementConstructor | undefined {
  const parent = outletAbove(this);
  this.depth = parent ? parent.depth + 1 : 0;
  const router = inject(this, Router);
  const view = router[VIEWS]()[this.depth];
  router[PROVIDE]?.(this, view);
  return view?.component;
}

/**
 * Defines `<xd-router-outlet>`, once per registry: call it before an outlet connects, after `provideRouter`.
 *
 * @param registry - The registry defining it, the global one by default.
 */
export function defineRouterOutlet(registry: CustomElementRegistry = customElements): void {
  if (SERVER) {
    (RouterOutlet.prototype as ServerOutlet)[SERVER_CONTENT] = serverContent;
  }

  if (!registry.get(ROUTER_OUTLET_TAG)) {
    registry.define(ROUTER_OUTLET_TAG, RouterOutlet);
  }
}
