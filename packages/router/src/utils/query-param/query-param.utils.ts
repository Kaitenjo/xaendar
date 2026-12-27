import type { Router } from '../../models/router/router.model';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { PendingNavigation } from '../../types/pending-navigation.type';
import type { QueryParam, QueryParamOptions } from '../../types/query-param.type';
import { firstValues } from '../query/query.utils';

/**
 * The writes of one task, navigated at once.
 */
type Batch = {
  readonly query: Record<string, string | null>;
  readonly promise: Promise<NavigationOutcome>;
  push: boolean;
  scroll: boolean;
};

const BATCHES = /* @__PURE__ */ new WeakMap<Router, Batch>();

/**
 * Finds the navigation in progress changing the page shown, whose guards or preloads still run: the writes made
 * meanwhile start from its URL.
 *
 * @param router - The router.
 * @returns The navigation, `undefined` for none, or for one to another page.
 */
function pendingWrite(router: Router): PendingNavigation | undefined {
  const pending = router.navigating();
  return pending?.path === router.path() ? pending! : undefined;
}

/**
 * Tells whether the browser is still to make a navigation in progress: the router prevented it until its guards and
 * preloads answer.
 *
 * @param pending - The navigation.
 * @returns Whether it is.
 */
function isHeld(pending: PendingNavigation): boolean {
  return navigation.currentEntry!.url !== pending.url;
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
    let batch = BATCHES.get(router);
    if (!batch) {
      const { promise, resolve, reject } = Promise.withResolvers<NavigationOutcome>();
      const created = batch = { query: Object.create(null) as Batch['query'], promise, push: false, scroll: false };
      BATCHES.set(router, created);
      queueMicrotask(() => {
        BATCHES.delete(router);
        // the page is being left (a link clicked while a field still writes): its parameter never takes the reader back
        const pending = router.navigating();
        if (pending && pending.path !== router.path()) {
          resolve('cancelled');
          return;
        }

        const hash = pending ? new URL(pending.url).hash.slice(1) : router.hash();
        // the entry a navigation superseded would have added is still to add
        const push = created.push || (pending?.navigationType === 'push' && isHeld(pending));
        try {
          // `?` is the current URL without its query, which `merge` then gives back with the parameters written
          resolve(router.navigate(hash ? `?#${hash}` : '?', { query: created.query, queryHandling: 'merge', replace: !push, scroll: created.scroll ? 'auto' : 'preserve' }));
        } catch (error) {
          // a router disposed, or never started: the promise of `set` tells
          reject(error);
        }
      });
    }

    const written = next === null || next === undefined ? null : serialize(next);
    const query = batch.query[name] = written === null || (fallback !== undefined && written === serialize(fallback)) ? null : written;
    // a parameter written with the value the URL holds asks for nothing: the first page set again by each search
    // never turns its typing into entries of the history
    if (query !== (Signal.subtle.untrack(router.query)[name] ?? null)) {
      batch.push ||= options.history === 'push';
      batch.scroll ||= options.scroll === 'auto';
    }
    return batch.promise;
  };
  param.update = change => {
    // an effect writing a parameter never runs again for what it wrote
    const current = Signal.subtle.untrack(() => {
      const written = BATCHES.get(router)?.query;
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
