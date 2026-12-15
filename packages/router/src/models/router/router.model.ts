import { inject } from '@xaendar/di';
import { matchRoutes } from '../../utils/match/match.utils';
import { allValues, firstValues, resolveQuery } from '../../utils/query/query.utils';
import { sameList, sameListRecord, sameRecord } from '../../utils/equality/equality.utils';
import { ROUTES } from '../../tokens/routes.token';
import { compileRoutes, type RouteRecord } from '../route-record/route-record.model';
import type { Getter } from '../../types/getter.type';
import type { HrefOptions } from '../../types/href-options.type';
import type { NavigateOptions } from '../../types/navigate-options.type';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { Route } from '../../types/route.type';
import type { RouteMatch } from '../../types/route-match.type';

/**
 * The state of the router after a navigation: one object per navigation, the values the getters read derived from it.
 */
type RouterState = {
  /**
   * The absolute URL shown.
   */
  readonly href: string;
  /**
   * Its path from the root of the application, `/` included.
   */
  readonly path: string;
  /**
   * Its query, with its `?`, empty for none.
   */
  readonly search: string;
  /**
   * Its fragment, with its `#`, empty for none.
   */
  readonly hash: string;
  /**
   * The data of its history entry.
   */
  readonly data: unknown;
  /**
   * What its path matches.
   */
  readonly match: RouteMatch;
  /**
   * How many navigations created the elements of the routes again (`force`, reloads).
   */
  readonly reloads: number;
};

/**
 * The `info` of the navigations `force` asks for, told from the others by identity.
 */
const FORCE = Object.freeze({ force: true });

/**
 * The key of the getter of the records of the routes showing an element, outermost first, the one of depth `n` shown
 * by the outlet of depth `n`: read by `<xd-router-outlet>` only.
 */
export const VIEWS: unique symbol = Symbol('views');

/**
 * The key of the getter of how many navigations created the elements of the routes again: read by
 * `<xd-router-outlet>` only.
 */
export const RELOADS: unique symbol = Symbol('reloads');

/**
 * The state before the router starts, and on the server for now: the root of the application, matching nothing.
 */
const INITIAL_STATE: RouterState = Object.freeze({
  href: 'http://localhost/',
  path: '/',
  search: '',
  hash: '',
  data: undefined,
  match: matchRoutes([], '/'),
  reloads: 0
});

/**
 * Removes the slashes around a path.
 *
 * @param path - The path.
 * @returns The path without its leading and trailing slashes.
 */
function trimSlashes(path: string): string {
  return path.replace(/^\/+|\/+$/g, '');
}

/**
 * The router of a document, on the Navigation API: it intercepts the navigations of the document inside the base of the
 * application (links, forms excluded, back and forward, `router.navigate`), matches their path against the routes
 * `provideRouter` gives and exposes the URL as signals read by calling them, as the signals of `@xaendar/core` are.
 *
 * A change of the query, the fragment or the parameters of the same routes changes only what reads them: the outlets
 * keep their elements. A navigation to the current URL is refused, unless `force` asks for it.
 *
 * The root creates it once per document, through `provideRouter`; inject it where it is read.
 *
 * @example
 * ```ts
 * class UserPage extends CustomElement {
 *   @Inject(Router) public accessor router!: Router;
 *   // template: {router.params().id} {router.query().tab}
 * }
 * ```
 */
export class Router {
  /**
   * The URL shown, from the root of the application: path, query and fragment (`/users/42?tab=posts#bio`).
   */
  public readonly url: Getter<string>;
  /**
   * The path shown, from the root of the application (`/users/42`).
   */
  public readonly path: Getter<string>;
  /**
   * The parameters of the segments of the routes matched, decoded (`{ id: '42' }` for `users/:id`).
   */
  public readonly params: Getter<Readonly<Record<string, string>>>;
  /**
   * The query parameters, the first value of a repeated one.
   */
  public readonly query: Getter<Readonly<Record<string, string>>>;
  /**
   * The query parameters, every value of each, in order.
   */
  public readonly queryAll: Getter<Readonly<Record<string, readonly string[]>>>;
  /**
   * The fragment, without its `#`, empty for none.
   */
  public readonly hash: Getter<string>;
  /**
   * The data of the navigation, the `data` option of `navigate`, given again by back, forward and reloads: `undefined`
   * for a navigation without, a link followed, an URL typed.
   */
  public readonly data: Getter<unknown>;
  /**
   * The routes matched, outermost first, empty when none matches.
   */
  public readonly matches: Getter<readonly Route[]>;
  /**
   * The records of the routes showing an element, outermost first: the one of depth `n` is shown by the outlet of
   * depth `n`.
   */
  public readonly [VIEWS]: Getter<readonly RouteRecord[]>;
  /**
   * How many navigations created the elements of the routes again.
   */
  public readonly [RELOADS]: Getter<number>;

  /**
   * The records of the routes, created once.
   */
  private readonly _records: readonly RouteRecord[] = compileRoutes(inject(ROUTES));
  /**
   * The state after the last navigation.
   */
  private readonly _state = new Signal.State<RouterState>(INITIAL_STATE);
  /**
   * The Navigation API of the document, once started.
   */
  private _navigation: Navigation | undefined;
  /**
   * The origin of the application, once started.
   */
  private _origin = 'http://localhost';
  /**
   * The path of the base of the application, ending with `/` (`/` for none).
   */
  private _base = '/';
  /**
   * Handles the `navigate` events of the document.
   */
  private readonly _listener = (event: NavigateEvent): void => this._onNavigate(event);

  /**
   * Creates the router of a document: the root does, through `provideRouter`.
   */
  constructor() {
    const state = this._state;
    const url = new Signal.Computed(() => {
      const { pathname, search, hash } = new URL(state.get().href);
      return `/${pathname.slice(this._base.length)}${search}${hash}`;
    });
    const path = new Signal.Computed(() => state.get().path);
    const search = new Signal.Computed(() => state.get().search);
    const hash = new Signal.Computed(() => state.get().hash.slice(1));
    const params = new Signal.Computed(() => state.get().match.params, { equals: sameRecord });
    const query = new Signal.Computed(() => firstValues(search.get()), { equals: sameRecord });
    const queryAll = new Signal.Computed(() => allValues(search.get()), { equals: sameListRecord });
    const data = new Signal.Computed(() => state.get().data);
    const records = new Signal.Computed(() => state.get().match.records, { equals: sameList });
    const matches = new Signal.Computed(() => records.get().map(record => record.route), { equals: sameList });
    const views = new Signal.Computed(() => records.get().filter(record => record.renders), { equals: sameList });
    const reloads = new Signal.Computed(() => state.get().reloads);
    this.url = () => url.get();
    this.path = () => path.get();
    this.params = () => params.get();
    this.query = () => query.get();
    this.queryAll = () => queryAll.get();
    this.hash = () => hash.get();
    this.data = () => data.get();
    this.matches = () => matches.get();
    this[VIEWS] = () => views.get();
    this[RELOADS] = () => reloads.get();
  }

  /**
   * Starts following the navigations of the document, from its current URL: `provideRouter` calls it when the root
   * starts. On the server, without a Navigation API nor a document, it does nothing for now.
   *
   * @returns A promise fulfilled once the routes of the current URL are loaded, `undefined` on the server and when
   *   already started.
   * @throws {TypeError} In a browser without the Navigation API.
   */
  public start(): Promise<void> | undefined {
    const navigation = (globalThis as { navigation?: Navigation }).navigation;
    if (!navigation) {
      if (typeof document !== 'undefined') {
        throw new TypeError('@xaendar/router needs the Navigation API, missing in this browser');
      }

      return undefined;
    }

    if (this._navigation) {
      return undefined;
    }

    this._navigation = navigation;
    // without a `<base href>`, `baseURI` is the URL of the page: the application is at the root of its origin
    const base = new URL(document.querySelector('base[href]') ? document.baseURI : '/', location.href);
    this._origin = base.origin;
    this._base = base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1);
    navigation.addEventListener('navigate', this._listener);
    // only the initial `about:blank` of a frame and a document no longer active have no current entry, nor an URL
    const entry = navigation.currentEntry!;
    return this._commit(new URL(entry.url!), entry.getState(), false);
  }

  /**
   * Navigates to a target: a path from the root of the application (`/users/42`, `users/42?tab=posts`), or a query
   * (`?tab=posts`) or a fragment (`#bio`) of the current path.
   *
   * @param target - The target.
   * @param options - The query added and its handling, the data of the navigation, whether it replaces the current
   *   history entry and whether it happens even to the current URL.
   * @returns A promise fulfilled with how the navigation ended once it did, rejected with the error of the loading of
   *   a route.
   * @throws {TypeError} Before the router starts.
   */
  public navigate(target: string, options: NavigateOptions = {}): Promise<NavigationOutcome> {
    const navigation = this._navigation;
    if (!navigation) {
      throw new TypeError('The router navigates once started, by provideRouter in provideRoot');
    }

    const url = this._resolve(target, options);
    if (!options.force && url.href === this._state.get().href) {
      return Promise.resolve('same-url');
    }

    // the lib of TypeScript types the promises as optional, which the Navigation API always gives
    const { finished } = navigation.navigate(url.href, {
      state: options.data,
      info: options.force ? FORCE : undefined,
      history: options.replace ? 'replace' : 'auto'
    });
    return finished!.then(
      (): NavigationOutcome => 'done',
      (error: unknown): NavigationOutcome => {
        if ((error as { name?: unknown } | null)?.name === 'AbortError') {
          return 'cancelled';
        }

        throw error;
      }
    );
  }

  /**
   * Makes the `href` of a link to a target, as `navigate` makes its URL: the base of the application included, without
   * the origin.
   *
   * @param target - The target, as `navigate` takes it.
   * @param options - The query added and its handling.
   * @returns The path, query and fragment of the URL (`/app/users/42?tab=posts`).
   */
  public href(target: string, options?: HrefOptions): string {
    const { pathname, search, hash } = this._resolve(target, options);
    return pathname + search + hash;
  }

  /**
   * Tells whether a target is the current path, or holds it with `exact: false` (the default): for the active class or
   * `aria-current` of a link, read in a binding, which runs again when the path changes. The query and the fragment of
   * the target are not compared.
   *
   * @param target - A path from the root of the application (`/users`, `users/42`).
   * @param options - Whether only the same path is active, not the paths below it.
   * @returns Whether it is active.
   *
   * @example
   * ```html
   * <a href="{router.href('/users')}" class.active="{router.isActive('/users')}"
   *    aria-current="{router.isActive('/users', { exact: true }) ? 'page' : null}">Users</a>
   * ```
   */
  public isActive(target: string, options?: { readonly exact?: boolean }): boolean {
    const path = trimSlashes(this.path());
    const targetPath = trimSlashes(target.split(/[?#]/, 1)[0]);
    return path === targetPath || (!options?.exact && (targetPath === '' || path.startsWith(`${targetPath}/`)));
  }

  /**
   * Stops following the navigations of the document: `disposeProviders(document)` calls it.
   */
  public [Symbol.dispose](): void {
    this._navigation?.removeEventListener('navigate', this._listener);
    this._navigation = undefined;
  }

  /**
   * Makes the absolute URL of a target.
   *
   * @param target - The target, as `navigate` takes it.
   * @param options - The query added and its handling.
   * @returns The URL.
   */
  private _resolve(target: string, options: HrefOptions | undefined): URL {
    const current = new URL(this._state.get().href);
    const first = target.charCodeAt(0);
    const url = first === 63 /* ? */ || first === 35 /* # */
      ? new URL(target, current)
      : new URL(target.replace(/^\/+/, ''), this._origin + this._base);
    url.search = resolveQuery(current.searchParams, url.searchParams, options?.query, options?.queryHandling).toString();
    return url;
  }

  /**
   * Reads the path of an URL from the root of the application.
   *
   * @param url - The URL.
   * @returns The path, `/` included, `undefined` for an URL out of the application (another origin, out of the base).
   */
  private _pathOf(url: URL): string | undefined {
    if (url.origin !== this._origin) {
      return undefined;
    }

    const { pathname } = url;
    if (pathname.startsWith(this._base)) {
      return `/${pathname.slice(this._base.length)}`;
    }

    // the base without its last slash, `/app` for `/app/`
    return `${pathname}/` === this._base ? '/' : undefined;
  }

  /**
   * Intercepts a navigation of the document into the application, refusing it when it goes to the current URL without
   * being forced, a reload or a move in the history.
   *
   * @param event - The event of the navigation.
   */
  private _onNavigate(event: NavigateEvent): void {
    if (!event.canIntercept || event.downloadRequest !== null || event.formData) {
      return;
    }

    const url = new URL(event.destination.url);
    if (this._pathOf(url) === undefined) {
      return;
    }

    const force = event.info === FORCE || event.navigationType === 'reload';
    if (!force && event.navigationType !== 'traverse' && url.href === this._state.get().href) {
      event.preventDefault();
      return;
    }

    const data = event.destination.getState();
    const signal = event.signal;
    event.intercept({ handler: () => this._commit(url, data, force, signal) });
  }

  /**
   * Shows an URL once the classes of the routes it matches are loaded, unless the navigation is cancelled meanwhile.
   *
   * @param url - The URL.
   * @param data - The data of its history entry.
   * @param force - Whether the elements of the routes are created again.
   * @param signal - Aborted when the navigation is cancelled, absent for the first.
   * @returns A promise fulfilled once shown, or cancelled.
   */
  private async _commit(url: URL, data: unknown, force: boolean, signal?: AbortSignal): Promise<void> {
    const path = this._pathOf(url) ?? '/';
    const match = matchRoutes(this._records, path);
    await Promise.all(match.records.map(record => record.load()));
    if (signal?.aborted) {
      return;
    }

    const { reloads } = this._state.get();
    this._state.set({ href: url.href, path, search: url.search, hash: url.hash, data, match, reloads: force ? reloads + 1 : reloads });
  }
}
