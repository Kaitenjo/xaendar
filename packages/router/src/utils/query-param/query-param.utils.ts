import { PENDING, type Router } from '../../models/router/router.model';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { PendingNavigation } from '../../types/pending-navigation.type';
import type { QueryParam, QueryParamOptions } from '../../types/query-param.type';
import { firstValues } from '../query/query.utils';

/**
 * The time between two navigations replacing the entry, in milliseconds: the browsers refuse the ones past 200 in 10
 * seconds, which a slider dragged asks for in 3, and its last value would be lost.
 */
const INTERVAL = 60;

/**
 * The writes navigated at once: the ones of one task, and the ones made while they wait for their turn.
 */
type Batch = {
  readonly query: Record<string, string | null>;
  /**
   * The path shown when they were asked for: they are never written into the URL of another page.
   */
  readonly path: string;
  readonly promise: Promise<NavigationOutcome>;
  push: boolean;
  scroll: boolean;
  /**
   * Waits for their turn, `undefined` when they do not wait.
   */
  timer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Navigates with them.
   */
  readonly write: () => void;
};

const BATCHES = /* @__PURE__ */ new WeakMap<Router, Batch>();

/**
 * When the next navigation replacing the entry may start, as `performance.now()` tells it.
 */
const TURNS = /* @__PURE__ */ new WeakMap<Router, number>();

/**
 * Reads the path of the page the parameters are written for: the one shown, or the first one while it loads.
 *
 * @param router - The router.
 * @returns The path.
 */
function pathOf(router: Router): string {
  return (router[PENDING]() && router.navigating()?.path) || router.path();
}

/**
 * Finds the navigation in progress changing the page shown, whose guards or preloads still run: the writes made
 * meanwhile start from its URL.
 *
 * @param router - The router.
 * @returns The navigation, `undefined` for none, or for one to another page.
 */
function pendingWrite(router: Router): PendingNavigation | undefined {
  const pending = router.navigating();
  return pending?.path === pathOf(router) ? pending! : undefined;
}

/**
 * Finds the writes waiting to be navigated: the ones of a page left meanwhile are none of the page shown.
 *
 * @param router - The router.
 * @returns Their batch, `undefined` for none.
 */
function waiting(router: Router): Batch | undefined {
  const batch = BATCHES.get(router);
  return batch?.path === Signal.subtle.untrack(() => pathOf(router)) ? batch : undefined;
}

/**
 * Tells whether the browser is still to make a navigation in progress: the router prevented it until its guards and
 * preloads answer.
 *
 * N.B. The address counts too: in a private window of Safari 26 the current entry stays the one the document loaded with.
 *
 * @param pending - The navigation.
 * @returns Whether it is.
 */
function isHeld(pending: PendingNavigation): boolean {
  return navigation.currentEntry!.url !== pending.url && location.href !== pending.url;
}

/**
 * Opens the batch the next writes go in, navigated in a microtask, or once its turn comes.
 *
 * @param router - The router.
 * @returns The batch.
 */
function open(router: Router): Batch {
  const { promise, resolve, reject } = Promise.withResolvers<NavigationOutcome>();
  const batch: Batch = {
    query: Object.create(null) as Batch['query'],
    path: Signal.subtle.untrack(() => pathOf(router)),
    promise,
    push: false,
    scroll: false,
    timer: undefined,
    write: () => {
      // the page shown now may have opened its own
      if (BATCHES.get(router) === batch) {
        BATCHES.delete(router);
      }

      const pending = router.navigating();
      // the page is left, or being left (a link clicked while a field still writes): its parameter never takes the
      // reader back, nor goes into the URL of the next page
      if (pathOf(router) !== batch.path || (pending && pending.path !== batch.path)) {
        resolve('cancelled');
        return;
      }

      const hash = pending ? new URL(pending.url).hash.slice(1) : router.hash();
      // the entry a navigation superseded would have added is still to add
      const push = batch.push || (pending?.navigationType === 'push' && isHeld(pending));
      try {
        // `?` is the current URL without its query, which `merge` then gives back with the parameters written
        resolve(router.navigate(hash ? `?#${hash}` : '?', { query: batch.query, queryHandling: 'merge', replace: !push, scroll: batch.scroll ? 'auto' : 'preserve' }));
        const started = router.navigating();
        // one the router holds is asked of the browser twice: once prevented, once its guards and preloads answered
        TURNS.set(router, performance.now() + (started && isHeld(started) ? 2 * INTERVAL : INTERVAL));
      } catch (error) {
        if (batch.timer === undefined) {
          // a router disposed, or never started: the promise of `set` tells
          reject(error);
        } else {
          // disposed of while they waited: as a page left
          resolve('cancelled');
        }
      }
    }
  };
  BATCHES.set(router, batch);
  queueMicrotask(() => {
    const wait = (TURNS.get(router) ?? 0) - performance.now();
    if (batch.push || wait <= 0) {
      batch.write();
    } else {
      batch.timer = setTimeout(batch.write, wait);
    }
  });
  return batch;
}

/**
 * Makes a parameter of the query a state: read by calling it, as a signal of the router is, and written with `set`,
 * which navigates to the same page with that parameter changed. The writes of one task (several parameters of a form
 * of filters) make one navigation, merged into the query of the URL, its fragment kept; a parameter set to its
 * default leaves the URL; `history: 'push'` and `scroll: 'auto'` count for the parameters whose value changes. The URL
 * stays the only state: `set` changes nothing until the navigation is shown, so a preload still loading (`preloadOn`) or
 * failing leaves the value as it is. A write made while a preload loads keeps the ones the navigation in progress
 * carries: that navigation answers `cancelled`, the next one shows them all.
 *
 * The first write replacing the entry navigates at once, the next ones at most once every 60 ms, with the last values: the
 * browsers refuse the navigations of a slider writing at each `input` for some seconds. One waiting for its turn
 * answers `cancelled` when the page changes meanwhile.
 *
 * @param router - The router of the document.
 * @param name - The name of the parameter.
 * @param options - How the value is read and written, its default, the history entry and the scroll.
 * @returns The parameter.
 *
 * @example
 * ```ts
 * readonly router = inject(Router);
 * readonly page = queryParam(this.router, 'page', { parse: Number, default: 1, history: 'push' });
 * readonly search = queryParam(this.router, 'q', { default: '' });
 * // template: {page()} <input #field value="{search()}" (input)="onSearch(field.value)" />
 * // onSearch(value) { this.search.set(value); }   nextPage() { this.page.update(page => page + 1); }
 * ```
 */
export function queryParam(router: Router, name: string): QueryParam<string | undefined>;
export function queryParam<Value>(router: Router, name: string, options: QueryParamOptions<Value> & { readonly parse: (value: string) => Value, readonly default: Value }): QueryParam<Value>;
export function queryParam(router: Router, name: string, options: QueryParamOptions<string> & { readonly parse?: undefined, readonly default: string }): QueryParam<string>;
export function queryParam<Value>(router: Router, name: string, options: QueryParamOptions<Value> & { readonly parse: (value: string) => Value }): QueryParam<Value | undefined>;
export function queryParam(router: Router, name: string, options: QueryParamOptions<string> & { readonly parse?: undefined }): QueryParam<string | undefined>;
export function queryParam<Value>(router: Router, name: string, options: QueryParamOptions<Value> = {}): QueryParam<Value> {
  const parse = options.parse ?? (value => value as Value);
  const serialize = options.serialize ?? String;
  const fallback = options.default as Value;
  const read = (raw: string | undefined): Value => raw === undefined ? fallback : parse(raw);
  // parsed once per change of the parameter, and notifying only when the value read changes
  const value = new Signal.Computed(() => read(router.query()[name]));

  const param = (() => value.get()) as QueryParam<Value>;
  param.set = next => {
    const batch = waiting(router) ?? open(router);
    const written = next === null || next === undefined ? null : serialize(next);
    const query = batch.query[name] = written === null || (fallback !== undefined && written === serialize(fallback)) ? null : written;
    // a parameter written with the value the URL holds asks for nothing: the first page set again by each search
    // never turns its typing into entries of the history
    if (query !== (Signal.subtle.untrack(router.query)[name] ?? null)) {
      batch.push ||= options.history === 'push';
      batch.scroll ||= options.scroll === 'auto';
    }

    if (batch.push && batch.timer !== undefined) {
      // an entry of the history is a step of the user, never one of a value sliding: it waits for no turn
      clearTimeout(batch.timer);
      batch.timer = undefined;
      queueMicrotask(batch.write);
    }

    return batch.promise;
  };
  param.update = change => {
    // an effect writing a parameter never runs again for what it wrote
    const current = Signal.subtle.untrack(() => {
      const written = waiting(router)?.query;
      if (written && name in written) {
        return read(written[name] ?? undefined);
      }

      const pending = pendingWrite(router);
      return pending ? read(firstValues(new URL(pending.url).search)[name]) : value.get();
    });
    return param.set(change(current));
  };
  return param;
}
