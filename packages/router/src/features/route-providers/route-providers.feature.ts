import { createInjector, inject, type InjectOptions, type Injector, provideOn, type Token } from '@xaendar/di';
import type { RouteRecord } from '../../models/route-record/route-record.model';
import { ErrorView, INITIAL_STATE, PROVIDE, type Router } from '../../models/router/router.model';
import type { GuardInject } from '../../types/guard.type';
import type { RouterFeature } from '../../types/router-feature.type';

/**
 * Gives the closest route declaring `providers`, from a route up through the routes above it.
 *
 * @param record - The record of the route, `undefined` for none.
 * @param stop - The record of a route above, rendering an element, where the search stops (excluded).
 * @returns The record, `undefined` for none.
 */
function providing(record: RouteRecord | undefined, stop?: RouteRecord): RouteRecord | undefined {
  for (let one = record; one && one !== stop; one = one.parent) {
    if (one.route.providers) {
      return one;
    }
  }

  return undefined;
}

/**
 * Disposes of injectors, the last created first: a route's before the ones of the routes above it, whose values its own
 * may use while disposed of.
 *
 * @param injectors - The injectors, in the order they were created.
 * @throws What a disposal throws, once every injector is disposed of: an `AggregateError` when several throw.
 */
function disposeAll(injectors: readonly Injector[]): void {
  const errors: unknown[] = [];
  for (let index = injectors.length - 1; index >= 0; index--) {
    try {
      injectors[index][Symbol.dispose]();
    } catch (error) {
      errors.push(error);
    }
  }

  if (errors.length) {
    throw errors.length === 1 ? errors[0] : new AggregateError(errors, '@xaendar/router: several values of the routes threw while disposed of');
  }
}

/**
 * Extends the router with the providers of the routes: one injector out of the DOM per route declaring `providers`,
 * given to the outlet showing the route, read by its guards and preloads.
 *
 * @param Base - The router to extend.
 * @returns The router providing them.
 */
function routeProviding(Base: typeof Router): typeof Router {
  return class ProvidingRouter extends Base {
    /**
     * The injectors of the routes declaring `providers`, created the first time one is asked for, each one's parent the
     * injector of the closest route above declaring `providers`, else the document.
     */
    private readonly _injectors = new Map<RouteRecord, Injector>();
    /**
     * What injects the values of each route declaring `providers` into its guards and preloads, made once.
     */
    private readonly _injects = new Map<RouteRecord, GuardInject>();
    /**
     * Whether the router is disposed of: a preload resuming afterwards creates no value nothing would dispose of.
     */
    private _disposed = false;
    /**
     * Whether the injectors nothing reads any more wait for the navigation in progress to be disposed of.
     */
    private _waits = false;

    /**
     * Gives an outlet the injector of the route it shows: the closest route declaring `providers` among it and the
     * routes above it showing no element, the error page the one of the route declaring it, none for the error page of
     * the options. Nothing for no route.
     *
     * @param outlet - The outlet.
     * @param view - The record of the route it shows, or the error page shown in its place; `undefined` for none.
     */
    public override [PROVIDE](outlet: Node, view: RouteRecord | ErrorView | undefined): void {
      const record = view instanceof ErrorView ? view.record : view;
      let stop = record?.parent;
      while (stop && !stop.renders) {
        stop = stop.parent;
      }

      const owner = this._disposed ? undefined : providing(record, stop);
      provideOn(outlet, owner ? this._injectorOf(owner) : null);
    }

    protected override _injectFor(record: RouteRecord | undefined): GuardInject | undefined {
      const owner = providing(record);
      if (!owner) {
        return undefined;
      }

      let injected = this._injects.get(owner);
      if (!injected) {
        // the injector of now: one disposed of meanwhile is created again
        injected = ((token: Token<unknown>, options?: InjectOptions) => inject(this._injectorOf(owner), token, options as InjectOptions & { readonly merge?: false })) as GuardInject;
        this._injects.set(owner, injected);
      }

      return injected;
    }

    /**
     * Disposes of the injectors of the routes the page shown no longer matches, once the outlets updated: the page left
     * still reads its values while it is destroyed. A page is shown by the navigation the router took last only (a
     * navigation superseded shows nothing), so the injectors a navigation refused or superseded created are disposed of
     * here too.
     */
    protected override _apply(...shown: Parameters<Router['_apply']>): void {
      super._apply(...shown);
      if (this._injectors.size) {
        queueMicrotask(() => this._prune());
      }
    }

    /**
     * Disposes of the injectors which waited for a navigation, once it showed no page either.
     */
    protected override _end(...ended: Parameters<Router['_end']>): void {
      super._end(...ended);
      if (this._waits) {
        queueMicrotask(() => this._prune());
      }
    }

    public override [Symbol.dispose](): void {
      super[Symbol.dispose]();
      this._disposed = true;
      const injectors = [...this._injectors.values()];
      this._injectors.clear();
      disposeAll(injectors);
    }

    /**
     * Gives the injector of a route declaring `providers`, created when it has none.
     *
     * @param record - The record of the route.
     * @returns The injector.
     */
    private _injectorOf(record: RouteRecord): Injector {
      if (this._disposed) {
        throw new Error('@xaendar/router: the router is disposed of, its routes provide no value any more');
      }

      let injector = this._injectors.get(record);
      if (!injector) {
        const above = providing(record.parent);
        injector = createInjector(record.route.providers!, above ? this._injectorOf(above) : this._document!);
        this._injectors.set(record, injector);
      }

      return injector;
    }

    /**
     * Disposes of the injectors of the routes neither the page shown nor a page kept (`withKeepAlive()`) matches, and
     * forgets the values their preloads read from them. Once the navigation in progress to another page is over: its
     * guards and preloads may have filled the values that page reads.
     */
    protected override _prune(): void {
      this._waits = this._state.get() === INITIAL_STATE || this._goesElsewhere();
      if (this._waits) {
        return;
      }

      const { records } = this._state.get().match;
      const left: Injector[] = [];
      for (const [record, injector] of this._injectors) {
        if (!records.includes(record) && !this._holds?.(record)) {
          this._injectors.delete(record);
          this._forget?.(record);
          left.push(injector);
        }
      }

      disposeAll(left);
    }
  };
}

const ROUTE_PROVIDERS: RouterFeature = { order: 12, extend: routeProviding };

/**
 * Gives the routes their `providers`: values provided to the element of a route, to the routes nested in it and to
 * what they render, and to its guards and preloads, through an injector out of the DOM (see `createInjector` of
 * `@xaendar/di`) the outlet showing the route holds.
 *
 * The values are created the first time they are injected and live while the route stays matched (whatever the
 * parameters, the query, `refresh()` or a navigation with `force`); they are disposed of once the navigation leaving it
 * is shown, after the page left is destroyed, a route's before the ones of the routes above it. A route without element
 * shares its values between the routes nested in it. With `withPreloadCache()`, the values kept for a move in the
 * history by a route and the routes nested in it are preloaded again once its values are disposed of. `canMatch` guards read the values of the routes above theirs only; an error page reads the ones of the route
 * declaring it. With `withKeepAlive()`, the values a page kept reads live as long as it is kept. Nothing is transferred from the server: each page rendered there gets its own values, disposed of with
 * it. The initializers of the class of a page run before the outlet adopts the element the server rendered, so they
 * never read the values of its route.
 *
 * @returns The feature, for `provideRouter`.
 * @example
 * ```ts
 * provideRouter([
 *   { path: 'admin', providers: [AdminStore], children: [
 *     { path: 'users', component: UsersPage },
 *     { path: 'settings', component: SettingsPage }
 *   ] }
 * ], withRouteProviders());
 * ```
 */
export function withRouteProviders(): RouterFeature {
  return ROUTE_PROVIDERS;
}
