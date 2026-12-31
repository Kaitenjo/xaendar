import type { RouteRecord } from '../../models/route-record/route-record.model';
import { INITIAL_STATE, type Router, type Run } from '../../models/router/router.model';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { RouterFeature } from '../../types/router-feature.type';

/**
 * Extends the router with the values preloaded kept by history entry, reused by a move back or forward to it.
 *
 * @param Base - The router to extend, with the preloads.
 * @returns The router keeping them.
 */
function caching(Base: typeof Router): typeof Router {
  return class CachingRouter extends Base {
    /**
     * The values of the routes declaring `preloadKeep`, by the `id` of the history entry that showed them.
     */
    private readonly _history = new Map<string, Map<RouteRecord, Readonly<Record<string, unknown>>>>();

    /**
     * When each object of values was first kept (`performance.now()`): a value kept from the page shown keeps it.
     */
    private readonly _loaded = new WeakMap<object, number>();

    /**
     * The values of the first page, maybe of the server or of a page prerendered at any time: never kept, whatever
     * entry shows them again (a fragment, a query, a route nested below the same one).
     */
    private readonly _unkept = new WeakSet<object>();

    /**
     * Gives back the values a route showed in the entry a move in the history goes back to, while they are fresh:
     * never for a navigation redirected, which shows another URL than the entry's.
     *
     * @param run - The guarding.
     * @param record - The record of the route.
     * @returns The values, `undefined` to preload them again.
     */
    protected override _reused(run: Run, record: RouteRecord): Readonly<Record<string, unknown>> | undefined {
      const keep = record.route.preloadKeep;
      if (run.entry === undefined || run.hops.length || keep === undefined) {
        return undefined;
      }

      const values = this._history.get(run.entry)?.get(record);
      return values && (keep === true || performance.now() - this._loaded.get(values)! <= keep) ? values : undefined;
    }

    /**
     * Keeps the values of the page shown under its history entry, and forgets the entries the history no longer holds.
     */
    protected override _apply(...shown: Parameters<Router['_apply']>): void {
      // the first page may show the values of the server, of a page prerendered at any time: never kept
      const first = this._state.get() === INITIAL_STATE;
      super._apply(...shown);
      // the one of the page shown: `refresh()` may end while the browser is on the entry of a page still loading
      const entry = this._navigation?.entries().find(({ key }) => key === this._entry.get());
      if (first) {
        for (const values of this._state.get().preloads.values()) {
          this._unkept.add(values);
        }
      }

      // without entries of its own (see `Untracked`), a page would give its values to another one
      if (first || !entry || this._untracked) {
        return;
      }

      if (this._history.size) {
        const ids = new Set(this._navigation!.entries().map(({ id }) => id));
        for (const id of this._history.keys()) {
          if (!ids.has(id)) {
            this._history.delete(id);
          }
        }
      }

      const { preloads, failure } = this._state.get();
      let kept: Map<RouteRecord, Readonly<Record<string, unknown>>> | undefined;
      if (!failure) {
        for (const [record, values] of preloads) {
          if (record.route.preloadKeep !== undefined && !this._unkept.has(values)) {
            (kept ??= new Map()).set(record, values);
            if (!this._loaded.has(values)) {
              this._loaded.set(values, performance.now());
            }
          }
        }
      }

      if (kept) {
        this._history.set(entry.id, kept);
      } else {
        this._history.delete(entry.id);
      }
    }

    /**
     * Keeps for the entry a script made for the URL shown, whose `id` is another one, the values of the entry left.
     *
     * @param event - The event of the navigation.
     */
    protected override _adopt(event: NavigateEvent): void {
      super._adopt(event);
      const { currentEntry, transition } = this._navigation!;
      const kept = this._history.get(transition!.from.id);
      if (kept) {
        this._history.set(currentEntry!.id, kept);
      }
    }

    /**
     * Forgets, in every entry, the values of a route and of the routes nested in it: their preloads read the values of
     * the route, disposed of (see `withRouteProviders()`).
     *
     * @param record - The record of the route.
     */
    protected override _forget(record: RouteRecord): void {
      super._forget?.(record);
      for (const kept of this._history.values()) {
        for (const one of kept.keys()) {
          let above: RouteRecord | undefined = one;
          while (above && above !== record) {
            above = above.parent;
          }

          if (above) {
            kept.delete(one);
          }
        }
      }
    }

    /**
     * Forgets the values of every entry: what `refresh()` loads again is fresher than they are.
     */
    public override refresh(): Promise<NavigationOutcome> {
      this._history.clear();
      return super.refresh();
    }

    public override [Symbol.dispose](): void {
      this._history.clear();
      super[Symbol.dispose]();
    }
  };
}

const PRELOAD_CACHE: RouterFeature = { order: 10, extend: caching };

/**
 * Keeps the values a route preloaded for a move back or forward in the history to the entry that showed them, instead
 * of preloading them again: for the routes declaring `preloadKeep`, the time in milliseconds the values stay fresh
 * since they were loaded, or `true` while the entry is in the history. Needs `withPreloads()`, which runs the preloads.
 *
 * The guards still run on every move; a navigation to a new entry (a link, `navigate`, a redirect), a reload and
 * `refresh()` preload again, `refresh()` also forgetting the values of the other entries: call it after a login or a
 * logout, so that no page shows the values of the previous user going back. A route below one that preloads again
 * preloads again too. The first page of the document, whose values may come from the server, is never kept. Values
 * stay in the memory of the tab, for the entries the history holds. In a private window of Safari 26, which does not
 * tell the entries apart, every move preloads again.
 *
 * @returns The feature, for `provideRouter`.
 * @example
 * ```ts
 * provideRouter([
 *   { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: 5 * 60_000 },
 *   { path: 'docs/:page', component: DocPage, preload: { doc }, preloadKeep: true }
 * ], withPreloads(), withPreloadCache());
 * ```
 */
export function withPreloadCache(): RouterFeature {
  return PRELOAD_CACHE;
}
