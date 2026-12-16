import { DIToken, inject, Provide } from '@xaendar/di';
import { ELEMENTS, ErrorView, RELOADS, Router, VIEWS } from '../../models/router/router.model';
import type { RouteRecord } from '../../models/route-record/route-record.model';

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
const REMOVALS: unique symbol = Symbol.for('xaendar.removals');

/**
 * `globalThis` as the outlet counts its removals on it.
 */
type RemovalsHost = { [REMOVALS]?: number };

/**
 * The outlet holding an element, which a nested outlet finds itself from: each outlet provides itself.
 */
const OUTLET = new DIToken<RouterOutlet>('ROUTER_OUTLET');

/**
 * Whether the class of the outlet received its provider.
 */
let provided = false;

/**
 * Shows the element of the route of its depth: the outlet of an application shows the outermost route matched, an
 * outlet inside that element the route nested in it, and so on. It keeps its element while the route stays the same,
 * whatever the query, the fragment, the parameters or the data, and creates it again for another route or a navigation
 * with `force`. When a guard, a preload or the loading of its route (or of a route nested in it) throws, it shows the
 * `errorComponent` of the route instead. The element it replaces is destroyed, as a removal of the framework destroys components.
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
   * The router, once connected.
   */
  private _router: Router | undefined;
  /**
   * The record of the route whose element it shows, or the error page shown in its place, `undefined` for none.
   */
  private _record: RouteRecord | ErrorView | undefined;
  /**
   * The count of the navigations creating the elements again when it showed its element, `-1` before the first.
   */
  private _reloads = -1;
  /**
   * Watches the route of its depth while connected.
   */
  private _watcher: Signal.subtle.Watcher | undefined;
  /**
   * The record of the route of its depth, or the error page shown in its place.
   */
  private _view: Signal.Computed<RouteRecord | ErrorView | undefined> | undefined;
  /**
   * The count of the navigations creating the elements again.
   */
  private _reloadCount: Signal.Computed<number> | undefined;

  /**
   * Finds its depth and the router, then shows the element of its route and follows it.
   */
  public connectedCallback(): void {
    const router = this._router = inject(this, Router);
    const parent = inject(this, OUTLET, { skipSelf: true, optional: true });
    const depth = this.depth = parent ? parent.depth + 1 : 0;
    const view = this._view = new Signal.Computed(() => router[VIEWS]()[depth]);
    const reloads = this._reloadCount = new Signal.Computed(() => router[RELOADS]());
    this._watcher ??= new Signal.subtle.Watcher(() => this._queue());
    this._watcher.watch(view, reloads);
    this._update();
  }

  /**
   * Stops following its route. Its element stays: removed with the DOM APIs, the outlet keeps it suspended and shows
   * it again once inserted, unless the route changed meanwhile.
   */
  public disconnectedCallback(): void {
    this._watcher!.unwatch(this._view!, this._reloadCount!);
  }

  /**
   * Queues an update after a change of the route of its depth, the signals being unreadable while they notify: the
   * watcher notifies once until `_update` watches again, so one update is queued for many changes.
   */
  private _queue(): void {
    queueMicrotask(() => {
      if (this.isConnected) {
        this._update();
      }
    });
  }

  /**
   * Shows the element of the route of its depth when the route or the count of the forced navigations changed, and
   * tells the router which element it shows, for the `canDeactivate` guards.
   */
  private _update(): void {
    const record = this._view!.get();
    const reloads = this._reloadCount!.get();
    this._watcher!.watch();
    if (record === this._record && reloads === this._reloads) {
      return;
    }

    const elements = this._router![ELEMENTS];
    if (this._record && !(this._record instanceof ErrorView)) {
      elements.delete(this._record);
    }

    this._record = record;
    this._reloads = reloads;
    const host = globalThis as RemovalsHost;
    host[REMOVALS] = (host[REMOVALS] ?? 0) + 1;
    try {
      this.replaceChildren();
    } finally {
      host[REMOVALS]--;
    }

    if (record?.component) {
      const element = new record.component();
      // an error page has no `canDeactivate` guard to give its element to
      if (!(record instanceof ErrorView)) {
        elements.set(record, element);
      }

      this.append(element);
    }
  }
}

/**
 * Defines `<xd-router-outlet>`, once per registry: call it before an outlet connects, after `provideRouter`.
 *
 * @param registry - The registry defining it, the global one by default.
 */
export function defineRouterOutlet(registry: CustomElementRegistry = customElements): void {
  if (!provided) {
    provided = true;
    Provide([{ token: OUTLET, factory: owner => owner as RouterOutlet }])(RouterOutlet);
  }

  if (!registry.get(ROUTER_OUTLET_TAG)) {
    registry.define(ROUTER_OUTLET_TAG, RouterOutlet);
  }
}
