import type { Router } from '../../models/router/router.model';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { QueryParam, QueryParamOptions } from '../../types/query-param.type';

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
 * Makes a parameter of the query a state: read by calling it, as a signal of the router is, and written with `set`,
 * which navigates to the same page with that parameter changed. The writes of one task (several parameters of a form
 * of filters) make one navigation, merged into the query of the URL, its fragment kept; a parameter set to its
 * default leaves the URL. The URL stays the only state: `set` changes nothing until the navigation is shown, so a
 * preload still loading (`preloadOn`) or failing leaves the value as it is.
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
 * // template: {page()} <input value="{search()}" (input)="{search.set($event.target.value)}">
 * // next page: this.page.update(page => page + 1)
 * ```
 */
export function queryParam(router: Router, name: string): QueryParam<string | undefined>;
export function queryParam<Value>(router: Router, name: string, options: QueryParamOptions<Value> & ({ readonly parse: (value: string) => Value } | { readonly default: Value })): QueryParam<Value>;
export function queryParam<Value = string>(router: Router, name: string, options: QueryParamOptions<Value>): QueryParam<Value | undefined>;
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
      const { promise, resolve } = Promise.withResolvers<NavigationOutcome>();
      const created = batch = { query: {}, promise, push: false, scroll: false };
      BATCHES.set(router, created);
      queueMicrotask(() => {
        BATCHES.delete(router);
        const hash = router.hash();
        // `?` is the URL shown without its query, which `merge` then gives back with the parameters written
        resolve(router.navigate(hash ? `?#${hash}` : '?', { query: created.query, queryHandling: 'merge', replace: !created.push, scroll: created.scroll ? 'auto' : 'preserve' }));
      });
    }

    const written = next === null || next === undefined ? null : serialize(next);
    batch.query[name] = written === null || (fallback !== undefined && written === serialize(fallback)) ? null : written;
    batch.push ||= options.history === 'push';
    batch.scroll ||= options.scroll === 'auto';
    return batch.promise;
  };
  param.update = change => {
    const pending = BATCHES.get(router)?.query;
    return param.set(change(pending && name in pending ? read(pending[name] ?? undefined) : value.get()));
  };
  return param;
}
