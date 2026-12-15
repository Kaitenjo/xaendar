import { DIToken, inject, Provide } from '@xaendar/di';
import { BINDINGS, ELEMENTS, RELOADS, Router, VIEWS } from '../../models/router/router.model';
import { sameRecord } from '../../utils/equality/equality.utils';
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
 * The values bound to the inputs of no element.
 */
const UNBOUND: Readonly<Record<string, unknown>> = Object.freeze({});

/**
 * The key of the metadata of the decorators, as `@xaendar/core` reads it.
 */
const METADATA: unique symbol = Symbol.for('Symbol.metadata') as never;

/**
 * The metadata of a component of `@xaendar/core`, as the router reads it: its `selector`, which `@WebComponent` writes,
 * and its inputs by alias (`aliasToAttribute`: alias or name → name of the property), which `@Property` and `@Model`
 * write.
 *
 * N.B. Deliberate: read through the registry of the symbols and two keys of core's `costants.ts`
 * (`INTERNAL_SELECTOR`, `INTERNAL_ALIAS_TO_ATTRIBUTE`), so that the router never imports core.
 */
type ComponentMetadata = {
  readonly selector?: unknown;
  readonly aliasToAttribute?: Readonly<Record<string, string>>;
};

/**
 * Whether the router may write a key into an element: an input of a component of `@xaendar/core` (`@Property`,
 * `@Model`, by the name of its property); for any other element, a property with a setter declared by its class or a
 * parent below `HTMLElement`. Never a field, a method nor a property of the DOM, nor an `@Inject` of a component.
 *
 * @param element - The element shown.
 * @param key - The key of a value bound.
 * @returns Whether it may.
 */
function hasInput(element: HTMLElement, key: string): boolean {
  const metadata = (element.constructor as { readonly [METADATA]?: ComponentMetadata })[METADATA];
  if (typeof metadata?.selector === 'string') {
    return !!metadata.aliasToAttribute && Object.values(metadata.aliasToAttribute).includes(key);
  }

  for (let prototype = Object.getPrototypeOf(element) as object | null; prototype && prototype !== HTMLElement.prototype; prototype = Object.getPrototypeOf(prototype) as object | null) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, key);
    if (descriptor) {
      return !!descriptor.set;
    }
  }

  return false;
}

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
 * with `force`. The element it replaces is destroyed, as a removal of the framework destroys components.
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
   * The record of the route whose element it shows, `undefined` for none.
   */
  private _record: RouteRecord | undefined;
  /**
   * The count of the navigations creating the elements again when it showed its element, `-1` before the first.
   */
  private _reloads = -1;
  /**
   * Watches the route of its depth while connected.
   */
  private _watcher: Signal.subtle.Watcher | undefined;
  /**
   * The record of the route of its depth.
   */
  private _view: Signal.Computed<RouteRecord | undefined> | undefined;
  /**
   * The count of the navigations creating the elements again.
   */
  private _reloadCount: Signal.Computed<number> | undefined;
  /**
   * The values bound to the inputs of its element, with `withComponentInputBinding` only.
   */
  private _bindings: Signal.Computed<Readonly<Record<string, unknown>>> | undefined;
  /**
   * The values last written into its element.
   */
  private _bound = UNBOUND;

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
    const bindings = router[BINDINGS];
    if (bindings) {
      this._bindings = new Signal.Computed(() => {
        const record = view.get();
        return record ? bindings(record) : UNBOUND;
      }, { equals: sameRecord });
      this._watcher.watch(this._bindings);
    }

    this._update();
  }

  /**
   * Stops following its route. Its element stays: removed with the DOM APIs, the outlet keeps it suspended and shows
   * it again once inserted, unless the route changed meanwhile.
   */
  public disconnectedCallback(): void {
    this._watcher!.unwatch(this._view!, this._reloadCount!);
    if (this._bindings) {
      this._watcher!.unwatch(this._bindings);
    }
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
   * tells the router which element it shows, for the `canDeactivate` guards; writes the values bound into its inputs,
   * before it connects.
   */
  private _update(): void {
    const record = this._view!.get();
    const reloads = this._reloadCount!.get();
    const values = this._bindings?.get();
    this._watcher!.watch();
    if (record === this._record && reloads === this._reloads) {
      if (values && record) {
        this._bind(this._router![ELEMENTS].get(record)!, values);
      }

      return;
    }

    const elements = this._router![ELEMENTS];
    if (this._record) {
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

    this._bound = UNBOUND;
    if (record?.component) {
      const element = new record.component();
      elements.set(record, element);
      if (values) {
        this._bind(element, values);
      }

      this.append(element);
    }
  }

  /**
   * Writes into the inputs of its element the values bound that changed, and `undefined` into the ones gone.
   *
   * @param element - Its element.
   * @param values - The values bound.
   */
  private _bind(element: HTMLElement, values: Readonly<Record<string, unknown>>): void {
    const bound = this._bound;
    this._bound = values;
    for (const key in values) {
      if ((!Object.hasOwn(bound, key) || !Object.is(bound[key], values[key])) && hasInput(element, key)) {
        (element as unknown as Record<string, unknown>)[key] = values[key];
      }
    }

    for (const key in bound) {
      if (!Object.hasOwn(values, key) && hasInput(element, key)) {
        (element as unknown as Record<string, unknown>)[key] = undefined;
      }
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
