import type { RouteRecord } from '../../models/route-record/route-record.model';
import { ABORTED, attempt, blame, Blamed, ignore, INITIAL_STATE, PREFETCH, type ContextOf, type Loading, type Preloaded, type Router, type Run } from '../../models/router/router.model';
import type { MaybeAsync } from '../../types/guard.type';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { RouteMatch } from '../../types/route-match.type';
import type { RouterFeature } from '../../types/router-feature.type';
import type { ServerPage } from '../../types/server-page.type';
import { HYDRATION, SERVER } from '../../utils/build-flags/build-flags.utils';
import { sameList, sameRecord } from '../../utils/equality/equality.utils';
import { matchGuarded } from '../../utils/match/match.utils';
import { isThenable } from '../../utils/maybe-async/maybe-async.utils';
import { preloadedByServer, toTransfer, TRANSFER_KEY } from '../../utils/server-transfer/server-transfer.utils';
import { guarded, keptRecords, sharedRecords, startRun } from '../guards/guards.feature';

/**
 * How long the values `prefetch()` preloaded wait for the navigation taking them, in milliseconds: a link hovered is
 * followed at once or not at all.
 */
const PREFETCH_LIFE = 30_000;

/**
 * The values `prefetch()` made the routes of an URL preload.
 */
type Prefetched = {
  /**
   * When they were asked for, as `performance.now()` tells it.
   */
  readonly time: number;
  /**
   * The routes they were preloaded for, matched without calling a guard: the navigation may match others.
   */
  readonly match: RouteMatch;
  /**
   * The values, by record.
   */
  readonly values: Promise<Preloaded>;
};

/**
 * Tells whether the preloads of a route depend on what changed between two queries: its `preloadOn` is `true` and they
 * differ, or names a key whose values, all of them in their order, do.
 *
 * @param record - The record of the route.
 * @param from - The query left, as the URL holds it.
 * @param to - The query of the destination.
 * @returns Whether its preloads run again.
 */
function queryChanged(record: RouteRecord, from: string, to: string): boolean {
  const on = record.route.preloadOn;
  if (!on || from === to) {
    return false;
  }

  if (on === true) {
    return true;
  }

  const left = new URLSearchParams(from);
  const reached = new URLSearchParams(to);
  return on.some(key => {
    const values = left.getAll(key);
    const others = reached.getAll(key);
    return values.length !== others.length || values.some((value, index) => value !== others[index]);
  });
}

/**
 * Extends the router with the preloads of its routes, called once the guards of a navigation let it go: with the guards
 * too, whatever the table declares.
 *
 * @param Base - The class of the router.
 * @returns The class running them.
 */
function preloading(Base: typeof Router): typeof Router {
  return class PreloadingRouter extends guarded(Base) {
    /**
     * The values `prefetch()` made the routes of an URL preload, by path and query: a navigation there takes them
     * instead of calling the preloads again (see {@link Prefetched}).
     */
    private readonly _prefetched = new Map<string, Prefetched>();
    /**
     * What aborts the last `refresh()`, which guards no navigation.
     */
    private _refreshing: AbortController | undefined;

    public override [PREFETCH](target: string | URL, preloads: boolean): Promise<unknown> | undefined {
      const loading = super[PREFETCH](target, preloads);
      if (!loading || !preloads) {
        return loading;
      }

      const from = this._state.get();
      if (from === INITIAL_STATE) {
        return loading;
      }

      const url = typeof target === 'string' ? new URL(this.href(target), this._origin) : target;
      const path = this._pathOf(url)!;
      const key = path + url.search;
      const prefetched = this._prefetched;
      const now = performance.now();
      // what was preloaded too long ago is never taken (`_apply` drops what was preloaded from another page): the first
      // ones of the map, which holds them in the order they were asked for
      for (const [other, { time }] of prefetched) {
        if (now - time <= PREFETCH_LIFE) {
          break;
        }

        prefetched.delete(other);
      }

      let entry = prefetched.get(key);
      if (!entry) {
        const run = startRun(from, 'push', false, new AbortController().signal);
        const match = matchGuarded(this._records, path) as RouteMatch;
        const first = keptRecords(match, from, sharedRecords(match, from));
        let values: MaybeAsync<Preloaded>;
        try {
          values = this._preload(run, match, first, url.search, this._context!(run, url, path, undefined));
        } catch {
          // the navigation calls the preloads itself, and shows what they throw
          return loading;
        }

        // values there at once are not kept: the navigation gets them as fast, and stays synchronous
        if (!isThenable(values)) {
          return loading;
        }

        // a navigation taking them calls the preloads itself when they failed
        const pending = Promise.resolve(values);
        pending.catch(ignore);
        prefetched.set(key, entry = { time: performance.now(), match, values: pending });
      }

      return Promise.all([loading, entry.values]);
    }

    /**
     * Shows the URL of the request of a page on the server, then transfers to the browser the values its routes
     * preloaded, which the first navigation of the browser reuses (see `_values`).
     *
     * @param page - The page.
     * @param url - The URL of the request.
     * @returns Whether a guard refused the URL, `undefined` when the page answers a redirection.
     */
    protected override async _serve(page: ServerPage, url: URL): Promise<boolean | undefined> {
      const blocked = await super._serve!(page, url);
      // nothing of it in the bundle of the browser
      if (SERVER && blocked === false) {
        const { match, preloads, failure } = this._state.get();
        // never an error page, whose error JSON does not hold
        const transfer = failure || !preloads.size ? undefined : toTransfer(this._records, this._base, this._pathOf(url)!, url.search, match.records, preloads);
        if (transfer) {
          page.state[TRANSFER_KEY] = transfer;
        }
      }

      return blocked;
    }

    /**
     * Drops what `prefetch()` preloaded from the page left: which routes preload again depends on the page shown.
     */
    protected override _apply(...shown: Parameters<Router['_apply']>): void {
      this._prefetched.clear();
      super._apply(...shown);
    }

    /**
     * Drops what `prefetch()` preloaded for the pages of a route whose values are disposed of: its preloads read them.
     *
     * @param record - The record of the route.
     */
    protected override _forget(record: RouteRecord): void {
      for (const [key, { match }] of this._prefetched) {
        if (match.records.includes(record)) {
          this._prefetched.delete(key);
        }
      }
    }

    public override [Symbol.dispose](): void {
      this._prefetched.clear();
      super[Symbol.dispose]();
    }

    /**
     * Runs the preloads of the routes shown again, as a reload does, keeping their elements: no guard is called, and the
     * values replace the ones of `preloaded()` once they are all loaded. What `prefetch()` preloaded is dropped, older than
     * what it loads, even when it shows no page (an error page, before the first navigation). A page whose lazy routes are
     * loading stays the navigation in progress.
     *
     * @returns A promise of `done`, or of `cancelled` when a navigation began meanwhile, rejected with what a preload
     *   throws, the page and its values kept.
     */
    public override refresh(): Promise<NavigationOutcome> {
      // an effect calling it depends on what it reads itself, not on the navigation in progress, which this one ends
      return Signal.subtle.untrack(() => {
        this._prefetched.clear();
        const from = this._state.get();
        if (from === INITIAL_STATE || from.failure || !this._navigation) {
          return super.refresh();
        }

        const guarding = this._pending;
        // past its guards, a navigation whose lazy routes are loading goes on in the browser: it stays the one in progress
        const isLoading = (!guarding || guarding === this._refreshing) && this._goesElsewhere();
        guarding?.abort();
        const controller = this._refreshing = this._pending = new AbortController();
        const url = new URL(from.href);
        const pending = isLoading ? undefined : this._begin(url, 'reload');
        if (guarding && pending) {
          // a move in the history the browser made already
          this._realign(pending);
        }

        const run = startRun(from, 'reload', true, controller.signal);
        const loaded = attempt(() => this._preload(run, from.match, 0, from.search, this._context!(run, url, from.path, from.data)));
        return new Promise<NavigationOutcome>((resolve, reject) => {
          // a navigation, another refresh or `cancel` ends it at once, whatever its preloads still wait for
          controller.signal.addEventListener('abort', () => resolve('cancelled'), { once: true });
          Promise.resolve(loaded).then(
            preloads => {
              // never once aborted: `_preload` then throws
              if (this._state.get() !== from) {
                // a navigation whose lazy routes were loading showed its page meanwhile
                resolve('cancelled');
                return;
              }

              this._apply(url, from.path, from.data, { match: from.match, preloads }, false);
              resolve('done');
            },
            (error: unknown) => reject(error instanceof Blamed ? error.error : error)
          );
        }).finally(() => {
          if (pending) {
            this._end(pending);
          }

          if (this._pending === controller) {
            this._pending = undefined;
          }
        });
      });
    }

    /**
     * Gives the values of the routes a navigation shows: for the first URL of a page the server rendered, the ones it
     * transferred (see `preloadedByServer`); for another, the ones `prefetch()` preloaded for its URL from this page.
     * Unless it carries what the preloads would read (its data) or asks for them again (`force`, a reload); else loads
     * them.
     *
     * @param run - The guarding.
     * @param url - The URL shown.
     * @param data - The data of its entry.
     * @param match - The match.
     * @param first - The index of the first record entered, or kept with other parameters.
     * @param context - Makes the context of the preloads.
     * @returns The values, by record.
     */
    protected override _values(run: Run, url: URL, data: unknown, match: RouteMatch, first: number, context: ContextOf): MaybeAsync<Preloaded> {
      const path = this._pathOf(url)!;
      if (HYDRATION && run.type === 'initial' && data === undefined && !(SERVER && this._server)) {
        const transferred = preloadedByServer(this._records, this._base, path, url.search, match.records);
        if (transferred) {
          return transferred;
        }
      }

      const preload = (): MaybeAsync<Preloaded> => this._preload(run, match, first, url.search, context);
      const key = path + url.search;
      const ready = this._prefetched.get(key);
      if (!ready || run.force || data !== undefined || performance.now() - ready.time > PREFETCH_LIFE || !sameList(ready.match.records, match.records) || !sameRecord(ready.match.params, match.params)) {
        return preload();
      }

      this._prefetched.delete(key);
      return ready.values.catch(() => undefined).then(values => {
        if (run.signal.aborted) {
          throw ABORTED;
        }

        return values ?? preload();
      });
    }

    /**
     * Loads the values the routes of a match preload, all at once: the routes entered, and the routes kept whose
     * parameters (of their segments and of their parents') changed or whose `preloadOn` names what changed of the query, or
     * all with `force` and reloads; the other routes keep the values they preloaded. The ones this guarding called already
     * are waited for, not called again.
     *
     * @param run - The guarding.
     * @param match - The match.
     * @param first - The index of the first record entered, or kept with other parameters.
     * @param search - The query of the destination.
     * @param context - Makes the context of the preloads.
     * @returns The values preloaded by record: at once when none runs or all answer at once, else a promise.
     */
    protected _preload(run: Run, match: RouteMatch, first: number, search: string, context: ContextOf): MaybeAsync<Preloaded> {
      const { records, levels } = match;
      const { from, loads } = run;
      if (SERVER && this._server) {
        this._announceCache!(records);
      }

      const preloads = new Map<RouteRecord, Readonly<Record<string, unknown>>>();
      const pending: Promise<unknown>[] = [];
      // what each route preloading gives the ones below it: its values, and what they still wait for
      const above: Loading[] = [];
      const keep = (record: RouteRecord, loading: Loading): void => {
        loads.set(record, loading);
        preloads.set(record, loading.values);
        above.push(loading);
      };
      // a route preloading again makes the ones below it preload again: their values may derive from its own
      let fresh = false;
      try {
        records.forEach((record, index) => {
          if (!record.preload.length) {
            return;
          }

          const called = loads.get(record);
          if (called) {
            keep(record, called);
            pending.push(...called.waited);
            return;
          }

          const previous = from.preloads.get(record);
          if (previous && index < first && !queryChanged(record, from.search, search)) {
            keep(record, { values: previous, waited: [] });
            return;
          }

          const reused = fresh ? undefined : this._reused?.(run, record);
          if (reused) {
            keep(record, { values: reused, waited: [] });
            return;
          }

          fresh = true;

          const values: Record<string, unknown> = {};
          const waited: Promise<unknown>[] = [];
          const given = context(record, levels[index], records);
          const parents = above.slice();
          const parent = (): Promise<Readonly<Record<string, unknown>>> => {
            const merged = Promise.all(parents.flatMap(one => one.waited)).then(
              () => Object.assign({}, ...parents.map(one => one.values)) as Readonly<Record<string, unknown>>,
              (error: unknown) => {
                // what the preload above threw, without the route `blame` names with it, as it does for every preload
                throw (error as Blamed).error;
              }
            );
            // a preload asking without waiting leaves no rejection unhandled: the route above reports its own error
            merged.catch(ignore);
            return merged;
          };

          keep(record, { values, waited });
          for (const [key, preload] of record.preload) {
            const value = blame(record, levels, () => this._call('preload', record, given.url, () => preload(given, parent), key));
            if (isThenable(value)) {
              const loading = Promise.resolve(value).then(result => {
                values[key] = result;
              });
              waited.push(loading);
              pending.push(loading);
            } else {
              values[key] = value;
            }
          }
        });
      } catch (error) {
        // a preload throwing at once leaves the ones already called pending: handled here, their rejection is no
        // unhandled one, which would end the process of a server
        for (const promise of pending) {
          promise.catch(ignore);
        }

        throw error;
      }

      if (!pending.length) {
        return preloads;
      }

      return Promise.all(pending).then(() => {
        if (run.signal.aborted) {
          throw ABORTED;
        }

        return preloads;
      });
    }
  };
}

/**
 * The feature of {@link withPreloads}, one for every router.
 */
const PRELOADS: RouterFeature = { order: 4, extend: preloading };

/**
 * Makes the router load what its routes `preload` before showing them, once the guards of the navigation let it go: the
 * page reads the values in `router.preloaded()`. It adds the values to `prefetch()` (`preloads: true`) and to
 * `router.refresh()`, and is what `withPreloadCache()` relies on.
 *
 * It includes what `withGuards()` does: an application giving it needs not give both. A table declaring a `preload`
 * without it is refused when the router starts, with a `TypeError`; an application whose routes declare none leaves it
 * out, and bundles none of it.
 *
 * @returns The feature, for `provideRouter`.
 * @example
 * await provideRoot(provideRouter([{ path: 'users/:id', component: UserPage, preload: { user } }], withPreloads()));
 */
export function withPreloads(): RouterFeature {
  return PRELOADS;
}
