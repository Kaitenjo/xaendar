import { inject, type InjectOptions, type Token } from '@xaendar/di';
import { andThen, isThenable, rescue } from '../../utils/maybe-async/maybe-async.utils';
import { matchGuarded, matchRoutes, NO_MATCH, Redirection } from '../../utils/match/match.utils';
import { allValues, firstValues, resolveQuery } from '../../utils/query/query.utils';
import { sameList, sameListRecord, sameRecord } from '../../utils/equality/equality.utils';
import { ROUTER_OPTIONS } from '../../tokens/router-options.token';
import { ROUTES } from '../../tokens/routes.token';
import { compileRoutes, type RouteRecord } from '../route-record/route-record.model';
import type { Getter } from '../../types/getter.type';
import type { GuardContext, GuardInject, GuardResult, MaybeAsync, RedirectCommand } from '../../types/guard.type';
import type { HrefOptions } from '../../types/href-options.type';
import type { NavigateOptions } from '../../types/navigate-options.type';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { PageHead } from '../../types/page-head.type';
import type { PendingNavigation } from '../../types/pending-navigation.type';
import type { Route } from '../../types/route.type';
import type { RouteMatch } from '../../types/route-match.type';
import type { ServerPage } from '../../types/server-page.type';
import { isNotFound } from '../../utils/not-found/not-found.utils';
import { readTransfer, recordsOf, toTransfer, TRANSFER_KEY } from '../../utils/server-transfer/server-transfer.utils';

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
   * The values its routes preloaded, by record.
   */
  readonly preloads: Preloaded;
  /**
   * How many navigations created the elements of the routes again (`force`, reloads).
   */
  readonly reloads: number;
  /**
   * The key of its history entry, `undefined` before the router starts.
   */
  readonly key: string | undefined;
  /**
   * The error page shown in place of the routes failing, `undefined` when none failed.
   */
  readonly failure: ErrorView | undefined;
};

/**
 * The values the routes of a match preloaded, by record: the records without preload have none.
 */
type Preloaded = ReadonlyMap<RouteRecord, Readonly<Record<string, unknown>>>;

/**
 * What a navigation shows once its guards let it: the match and the values its routes preloaded.
 */
type Decided = {
  /**
   * What its path matches.
   */
  readonly match: RouteMatch;
  /**
   * The values its routes preloaded.
   */
  readonly preloads: Preloaded;
  /**
   * The error page shown, when a guard, a preload or a loading of a route threw.
   */
  readonly failure?: ErrorView | undefined;
};

/**
 * The values preloaded by no route.
 */
const NO_PRELOADS: Preloaded = /* @__PURE__ */ new Map();

/**
 * What a navigation refused shows: no route.
 */
const NOTHING: Decided = /* @__PURE__ */ Object.freeze({ match: NO_MATCH, preloads: NO_PRELOADS });

/**
 * The most redirects a navigation follows: past it, the routes redirect in a loop.
 */
const MAX_REDIRECTS = 10;

/**
 * The `info` of a navigation `router.navigate` asks for: whether it is forced, and how it ended once the router guarded
 * it, which the promise of `navigate` gives instead of the end of the navigation it prevented.
 */
class Ticket {
  /**
   * Whether the router prevented the navigation to guard it, the ticket then telling how it ended.
   */
  public deferred = false;
  /**
   * Fulfilled with how the navigation ended, rejected with what a guard threw.
   */
  public readonly promise: Promise<NavigationOutcome>;
  /**
   * Whether the navigation creates the elements of the routes again.
   */
  public readonly force: boolean;
  /**
   * Whether the navigation is animated with a view transition, `undefined` for the option of the router.
   */
  public readonly viewTransition: boolean | undefined;
  /**
   * Whether the navigation keeps the scroll position of the page (`scroll: 'preserve'`).
   */
  public readonly keepScroll: boolean;
  /**
   * Fulfils the promise.
   */
  private _resolve!: (outcome: NavigationOutcome) => void;
  /**
   * Rejects the promise.
   */
  private _reject!: (error: unknown) => void;

  /**
   * Creates the ticket of a navigation.
   *
   * @param force - Whether the navigation creates the elements of the routes again.
   * @param viewTransition - Whether it is animated with a view transition, `undefined` for the option of the router.
   * @param keepScroll - Whether it keeps the scroll position of the page.
   */
  constructor(force: boolean, viewTransition: boolean | undefined, keepScroll: boolean) {
    this.force = force;
    this.viewTransition = viewTransition;
    this.keepScroll = keepScroll;
    this.promise = new Promise<NavigationOutcome>((resolve, reject) => {
      this._resolve = resolve;
      this._reject = reject;
    });
  }

  /**
   * Tells how the navigation ended: the first call wins, as the promise settles once.
   *
   * @param outcome - How it ended.
   */
  public settle(outcome: NavigationOutcome): void {
    this._resolve(outcome);
  }

  /**
   * Tells the navigation failed, unless it ended already.
   *
   * @param error - What a guard threw.
   */
  public fail(error: unknown): void {
    this._reject(error);
  }
}

/**
 * The `info` of a navigation the router issues again once its guards let it: shown at once, with the match the guards
 * passed, when it goes to the same URL.
 */
class Passed implements Decided {
  /**
   * The URL guarded.
   */
  public readonly href: string;
  /**
   * The match the guards passed.
   */
  public readonly match: RouteMatch;
  /**
   * The values its routes preloaded.
   */
  public readonly preloads: Preloaded;
  /**
   * Whether the elements of the routes are created again.
   */
  public readonly force: boolean;
  /**
   * The error page shown.
   */
  public readonly failure: ErrorView | undefined;
  /**
   * Whether it is animated with a view transition, `undefined` for the option of the router.
   */
  public readonly viewTransition: boolean | undefined;
  /**
   * Whether it keeps the scroll position of the page.
   */
  public readonly keepScroll: boolean;

  /**
   * Creates the info of a navigation guarded.
   *
   * @param allowed - What its guards let it show.
   * @param viewTransition - Whether it is animated with a view transition, `undefined` for the option of the router.
   * @param keepScroll - Whether it keeps the scroll position of the page.
   */
  constructor(allowed: Allowed, viewTransition?: boolean, keepScroll = false) {
    this.viewTransition = viewTransition;
    this.keepScroll = keepScroll;
    this.href = allowed.url.href;
    this.match = allowed.match;
    this.preloads = allowed.preloads;
    this.force = allowed.force;
    this.failure = allowed.failure;
  }
}

/**
 * The error page an outlet shows in place of the routes failing: one object per failure, so that the outlet creates
 * the element again when the navigation is tried again.
 */
export class ErrorView {
  /**
   * The record of the route declaring the `errorComponent`, `undefined` for the one of the options of the router.
   */
  public readonly record: RouteRecord | undefined;
  /**
   * The class of the element shown.
   */
  public readonly component: CustomElementConstructor;
  /**
   * What the guard, the preload or the loading threw.
   */
  public readonly error: unknown;

  /**
   * Creates the error page of a failure.
   *
   * @param record - The record of the route declaring the `errorComponent`, `undefined` for the options'.
   * @param component - The class of the element shown.
   * @param error - What was thrown.
   */
  constructor(record: RouteRecord | undefined, component: CustomElementConstructor, error: unknown) {
    this.record = record;
    this.component = component;
    this.error = error;
  }
}

/**
 * What a guard, a preload or a loading of a route threw, with the route: the error page shown is the one of the route or
 * of the closest route holding it that declares one.
 */
class Blamed {
  /**
   * The record of the route, `undefined` when no route is to blame (redirects in a loop).
   */
  public readonly record: RouteRecord | undefined;
  /**
   * What was thrown.
   */
  public readonly error: unknown;
  /**
   * The parameters matched.
   */
  public readonly params: Readonly<Record<string, string>>;

  /**
   * Blames a route for an error.
   *
   * @param record - The record of the route, `undefined` for none.
   * @param error - What was thrown.
   * @param params - The parameters matched.
   */
  constructor(record: RouteRecord | undefined, error: unknown, params: Readonly<Record<string, string>>) {
    this.record = record;
    this.error = error;
    this.params = params;
  }
}

/**
 * The `info` of the navigations taking the URL back to the one shown, after guards refused a move in the history they
 * could not prevent: the router shows nothing new.
 */
const REVERT = /* @__PURE__ */ Object.freeze({ revert: true });

/**
 * Thrown by the guards of a navigation another one superseded: none is called once it is.
 */
const ABORTED = /* @__PURE__ */ Object.freeze({ aborted: true });

/**
 * Calls a function of a route, blaming the route for what it throws or rejects with (a superseded guarding excepted).
 *
 * @param record - The record of the route.
 * @param params - The parameters matched.
 * @param call - The function.
 * @returns What it returns.
 * @throws {Blamed} What it throws, with the route.
 */
function blame<Value>(record: RouteRecord, params: Readonly<Record<string, string>>, call: () => MaybeAsync<Value>): MaybeAsync<Value> {
  return rescue(call, error => {
    throw error === ABORTED ? error : new Blamed(record, error, params);
  });
}

/**
 * What the guards of a navigation answered: refused.
 */
const BLOCKED = 'blocked';

/**
 * What the guards of a navigation answered: let go, possibly to another URL.
 */
type Allowed = Decided & {
  /**
   * The URL shown, the one of the navigation or the one it was redirected to.
   */
  readonly url: URL;
  /**
   * The data of its history entry.
   */
  readonly data: unknown;
  /**
   * Whether the elements of the routes are created again.
   */
  readonly force: boolean;
  /**
   * Whether a guard or a `redirectTo` changed the URL.
   */
  readonly redirected: boolean;
  /**
   * Whether the navigation redirected replaces the current history entry.
   */
  readonly replace: boolean;
};

/**
 * The guarding of a navigation: what it started from, and what its redirects carry from one URL to the next.
 */
type Run = {
  /**
   * The type of the navigation, `initial` for the URL the page opens on.
   */
  readonly type: NavigationType | 'initial';
  /**
   * Whether the elements of the routes are created again: every route is left and entered.
   */
  readonly force: boolean;
  /**
   * Aborted when another navigation supersedes it.
   */
  readonly signal: AbortSignal;
  /**
   * The state when it started.
   */
  readonly from: RouterState;
  /**
   * The records whose `canDeactivate` guards let it go, not called again after a redirect.
   */
  readonly deactivated: Set<RouteRecord>;
  /**
   * The URLs it was redirected from, in order.
   */
  readonly hops: string[];
  /**
   * Whether the navigation, once redirected, replaces the current history entry.
   */
  replace: boolean;
};

/**
 * Calls a function, turning what it throws into a rejected promise.
 *
 * @param call - The function.
 * @returns What it returns, or a promise rejected with what it throws.
 */
function attempt<Value>(call: () => MaybeAsync<Value>): MaybeAsync<Value> {
  try {
    return call();
  } catch (error) {
    return Promise.reject(error);
  }
}

/**
 * Tells whether an error ends a navigation another one superseded, or a move to an entry no longer in the history.
 *
 * @param error - The error.
 * @returns Whether the navigation was cancelled.
 */
function isCancellation(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'AbortError' || name === 'InvalidStateError';
}

/**
 * Does nothing: ignores the rejection of the navigations whose end the router does not wait for.
 */
function ignore(): void {
  // nothing
}

/**
 * Gives the promise of the end of a navigation, its commit's rejection handled: the browser reports a rejected promise
 * of a navigation nothing reads (a navigation prevented to be guarded, superseded).
 *
 * N.B. The lib of TypeScript types the promises as optional, which the Navigation API always gives.
 *
 * @param result - The promises of the navigation.
 * @returns The promise of its end.
 */
function finishedOf(result: NavigationResult): Promise<NavigationHistoryEntry> {
  result.committed!.catch(ignore);
  return result.finished!;
}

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
 * The key of the elements the outlets show, by record: written by `<xd-router-outlet>`, read for the `canDeactivate`
 * guards.
 */
export const ELEMENTS: unique symbol = Symbol('elements');

/**
 * The key of the getter telling whether the router has shown no navigation yet, started or not: read by
 * `<xd-router-outlet>` only, which keeps the page the server rendered meanwhile.
 */
export const PENDING: unique symbol = Symbol('pending');

/**
 * The key of the method starting the router from the document whose root starts it, which `provideRouter` calls: out of
 * the public API, `start()` starting it from the document of the window.
 */
export const START: unique symbol = Symbol('start');

/**
 * The key of the page (see `ServerPage`) on the document of a page `@xaendar/ssr` renders.
 *
 * N.B. A key of the global symbol registry, the one of `@xaendar/ssr`, read without depending on it: never change it.
 */
const PAGE = Symbol.for('xaendar.page');

/**
 * Whether two navigations in progress are the same: a navigation issued again once guarded stays the one in progress.
 *
 * @param a - A navigation in progress, or none.
 * @param b - Another one, or none.
 * @returns Whether they are.
 */
function samePending(a: PendingNavigation | null, b: PendingNavigation | null): boolean {
  return a?.url === b?.url && a?.navigationType === b?.navigationType;
}

/**
 * The state before the router starts, and on the server for now: the root of the application, matching nothing.
 */
const INITIAL_STATE: RouterState = /* @__PURE__ */ Object.freeze({
  href: 'http://localhost/',
  path: '/',
  search: '',
  hash: '',
  data: undefined,
  match: NO_MATCH,
  preloads: NO_PRELOADS,
  reloads: 0,
  key: undefined,
  failure: undefined
});

/**
 * The style hiding the live region announcing the pages, read by screen readers only.
 */
const VISUALLY_HIDDEN = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap';

/**
 * Finds an element by its `id` in a document or a shadow root, then in the open shadow roots it holds, at any depth: the
 * browser looks for the fragment of an URL in the document only.
 *
 * @param root - The document or the shadow root.
 * @param id - The `id`.
 * @returns The element, `null` when none has it.
 */
function findById(root: Document | ShadowRoot, id: string): Element | null {
  const found = root.getElementById(id);
  if (found) {
    return found;
  }

  for (const element of root.querySelectorAll('*')) {
    const inner = element.shadowRoot && findById(element.shadowRoot, id);
    if (inner) {
      return inner;
    }
  }

  return null;
}

/**
 * Decodes the fragment of an URL, as the browser does to find its element.
 *
 * @param fragment - The fragment, without its `#`.
 * @returns It decoded, as written when its encoding is invalid.
 */
function decodeFragment(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

/**
 * Removes the slashes around a path.
 *
 * @param path - The path.
 * @returns The path without its leading and trailing slashes.
 */
function trimSlashes(path: string): string {
  // indexes, not a regular expression: `/^\/+|\/+$/` takes a time growing with the square of a run of slashes
  let start = 0;
  let end = path.length;
  while (start < end && path.charCodeAt(start) === 47 /* / */) {
    start++;
  }

  while (end > start && path.charCodeAt(end - 1) === 47 /* / */) {
    end--;
  }

  return path.slice(start, end);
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
  public readonly [VIEWS]: Getter<readonly (RouteRecord | ErrorView)[]>;
  /**
   * How many navigations created the elements of the routes again.
   */
  public readonly [RELOADS]: Getter<number>;
  /**
   * Whether no navigation was shown yet: `true` until the first URL is committed, refused included.
   */
  public readonly [PENDING]: Getter<boolean>;
  /**
   * The values the routes matched preloaded (their `preload`), by key, the innermost route winning for a key several
   * declare: ready when the page is shown, the navigation waiting for them.
   */
  public readonly preloaded: Getter<Readonly<Record<string, unknown>>>;
  /**
   * The navigation the router handles, from its start to its page shown (guards, preloads and lazy routes included),
   * `null` once it ends, refused, failed or superseded: for a progress bar or `aria-busy`.
   */
  public readonly navigating: Getter<PendingNavigation | null>;
  /**
   * What a guard, a preload or the loading of a route threw, which the `errorComponent` shown in its place reads;
   * `undefined` while no error page is shown.
   */
  public readonly error: Getter<unknown>;
  /**
   * The title of the page shown: the `title` of the innermost route matched declaring one, `undefined` when none does
   * and while an error page is shown (the error page writes its own). The `title` option of `provideRouter` makes the
   * `document.title` of it.
   */
  public readonly title: Getter<string | undefined>;
  /**
   * The elements the outlets show, by the record of their route.
   */
  public readonly [ELEMENTS] = new Map<RouteRecord, HTMLElement>();

  /**
   * The records of the routes, created once.
   */
  private readonly _records: readonly RouteRecord[] = compileRoutes(inject(ROUTES));
  /**
   * Whether a route has a guard or redirects: the navigations of a table without any are never guarded.
   */
  private readonly _guarded = this._records.some(record => record.guarded);
  /**
   * The options of `provideRouter`.
   */
  private readonly _options = inject(ROUTER_OPTIONS);
  /**
   * Aborts the guarding running, if any.
   */
  private _pending: AbortController | undefined;
  /**
   * Aborts the guarding of a move in the history the router could not prevent, which the address bar shows meanwhile.
   */
  private _inPlace: AbortController | undefined;
  /**
   * Injects into the guards the values the root of the document gives.
   */
  private readonly _inject = ((token: Token<unknown>, options?: InjectOptions) => inject(this._document!, token, options as InjectOptions & { readonly merge?: false })) as GuardInject;
  /**
   * The document whose root started the router, the one of the window or of a page rendered on the server: the guards
   * inject from its root.
   */
  private _document: Node | undefined;
  /**
   * The page rendered on the server, whose response the router writes, `undefined` in the browser.
   */
  private _server: ServerPage | undefined;
  /**
   * The state after the last navigation.
   */
  private readonly _state = new Signal.State<RouterState>(INITIAL_STATE);
  /**
   * The navigation in progress, a new object for each: ended only by its own end, never by the end of one it superseded.
   */
  private readonly _navigating = new Signal.State<PendingNavigation | null>(null);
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
   * Whether the router could not start, in a browser without the Navigation API: its state describes the URL of the
   * document, matching no route, and the outlets keep waiting, so that the page the server rendered stays.
   */
  private _unrouted = false;
  /**
   * The live region announcing the pages, once created.
   */
  private _announcer: HTMLElement | undefined;
  /**
   * The links and metas of `document.head` written for the page shown (see `_writeHead`).
   */
  private _head: ReadonlySet<Element> = new Set();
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
    const views = new Signal.Computed(() => {
      const { failure } = state.get();
      const shown = records.get();
      if (!failure) {
        return shown.filter(record => record.renders);
      }

      // the match ends with the route declaring the error page, which shows it in place of its element
      const above: (RouteRecord | ErrorView)[] = (failure.record ? shown.slice(0, -1) : []).filter(record => record.renders);
      above.push(failure);
      return above;
    }, { equals: sameList });
    const error = new Signal.Computed(() => state.get().failure?.error);
    const reloads = new Signal.Computed(() => state.get().reloads);
    const preloaded = new Signal.Computed(() => {
      const { preloads } = state.get();
      const values: Record<string, unknown> = {};
      for (const record of records.get()) {
        Object.assign(values, preloads.get(record));
      }

      return values;
    }, { equals: sameRecord });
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
    const pending = new Signal.Computed(() => state.get() === INITIAL_STATE || this._unrouted);
    this[PENDING] = () => pending.get();
    this.preloaded = () => preloaded.get();
    const navigating = new Signal.Computed(() => this._navigating.get(), { equals: samePending });
    this.navigating = () => navigating.get();
    this.error = () => error.get();
    const title = new Signal.Computed(() => {
      if (state.get().failure) {
        return undefined;
      }

      const shown = records.get();
      for (let i = shown.length - 1; i >= 0; i--) {
        const given = shown[i].route.title;
        if (given !== undefined) {
          return typeof given === 'string' ? given : given({ params: params.get(), query: query.get(), preloaded: preloaded.get() });
        }
      }

      return undefined;
    });
    this.title = () => title.get();
  }

  /**
   * Starts following the navigations of the document, from its current URL, guarded as any navigation. On the server,
   * the page `@xaendar/ssr` renders is rendered instead (see {@link START}).
   *
   * @returns A promise fulfilled once the routes of the current URL are guarded and loaded (rejected with what a guard
   *   throws), `undefined` without a page to render on the server and when already started.
   * @throws {TypeError} In a browser without the Navigation API.
   */
  public start(): Promise<void> | undefined {
    return this[START](globalThis.document);
  }

  /**
   * Starts the router from the document whose root starts it, which `provideRouter` gives. A document of a page
   * `@xaendar/ssr` renders holds the request (see `ServerPage`): the router renders its route once (see
   * `_startOnServer`), following no navigation. Without a page nor a Navigation API, on the server, it does nothing.
   *
   * @param owner - The document, the one of the window in a browser.
   * @returns As {@link start}.
   * @throws {TypeError} In a browser without the Navigation API.
   */
  public [START](owner: Node | undefined): Promise<void> | undefined {
    const navigation = (globalThis as { navigation?: Navigation }).navigation;
    const page = (owner as Partial<Record<typeof PAGE, ServerPage>> | undefined)?.[PAGE];
    if (page?.url !== undefined) {
      return this._document ? undefined : this._startOnServer(owner!, page, page.url);
    }

    if (!navigation) {
      if (typeof document !== 'undefined') {
        // the getters and `href` still describe the page: its links, written by the server, keep their URLs
        this._readBase();
        const url = new URL(location.href);
        this._unrouted = true;
        this._state.set({ ...INITIAL_STATE, href: url.href, path: this._pathOf(url) ?? '/', search: url.search, hash: url.hash });
        throw new TypeError('@xaendar/router needs the Navigation API, missing in this browser');
      }

      return undefined;
    }

    if (this._navigation) {
      return undefined;
    }

    this._document = owner;
    this._navigation = navigation;
    this._readBase();
    navigation.addEventListener('navigate', this._listener);
    // only the initial `about:blank` of a frame and a document no longer active have no current entry, nor an URL
    const entry = navigation.currentEntry!;
    const url = new URL(entry.url!);
    const data = entry.getState();
    const pending = this._begin(url, 'initial');
    const end = (): void => this._end(pending);
    // a page out of the base shows no route, as on the server: its links into the base are navigations as any
    if (this._pathOf(url) === undefined) {
      return this._commit(url, data, false, undefined, NOTHING).finally(end);
    }

    if (!this._guarded) {
      return this._commit(url, data, false).finally(end);
    }

    const transferred = this._transferred(url, data);
    if (transferred) {
      return this._commit(url, data, false, undefined, transferred).finally(end);
    }

    const controller = this._pending = new AbortController();
    const guarded = attempt(() => this._decide(this._run('initial', false, controller.signal), url, data));
    return Promise.resolve(guarded).then(
      result => {
        if (controller.signal.aborted) {
          return undefined;
        }

        this._pending = undefined;
        if (result === BLOCKED || !result.redirected) {
          return this._commit(url, data, false, undefined, result === BLOCKED ? NOTHING : result);
        }

        const finished = finishedOf(navigation.navigate(result.url.href, { state: result.data, history: 'replace', info: new Passed(result) }));
        return finished.then(ignore, (error: unknown) => {
          if (!isCancellation(error)) {
            throw error;
          }
        });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          this._pending = undefined;
          throw error;
        }
      }
    ).finally(end);
  }

  /**
   * Renders the route of the request of a page on the server: the URL guarded as the first one of a browser, its classes
   * loaded, its values preloaded, with the base of the page, then the response written into the page (see
   * `_respond`). A redirection renders no route: the page answers it. An URL out of the base renders none and answers 404.
   * The guards get the signal of the page, aborting with the rendering.
   *
   * @param owner - The document of the page.
   * @param page - The page.
   * @param target - The URL of the request.
   * @returns A promise fulfilled once the route is rendered, rejected with what a guard throws without error page.
   */
  private async _startOnServer(owner: Node, page: ServerPage, target: string): Promise<void> {
    this._document = owner;
    this._server = page;
    const base = new URL(page.base, this._origin).pathname;
    this._base = base.slice(0, base.lastIndexOf('/') + 1);
    const url = new URL(target, this._origin);
    if (this._pathOf(url) === undefined) {
      page.status ??= 404;
      return;
    }

    const pending = this._begin(url, 'initial');
    try {
      let blocked = false;
      if (!this._guarded) {
        await this._commit(url, undefined, false);
      } else {
        const result = await attempt(() => this._decide(this._run('initial', false, page.signal ?? new AbortController().signal), url, undefined));
        if (result !== BLOCKED && result.redirected) {
          page.status ??= 302;
          page.location ??= `${result.url.pathname}${result.url.search}${result.url.hash}`;
          return;
        }

        blocked = result === BLOCKED;
        await this._commit(url, undefined, false, undefined, blocked ? NOTHING : result as Allowed);
        const { match, preloads, failure } = this._state.get();
        // what the browser reuses at its first navigation: never an error page, whose error JSON does not hold
        const transfer = blocked || failure ? undefined : toTransfer(this._records, this._base, this._pathOf(url)!, url.search, match.records, preloads);
        if (transfer) {
          page.state[TRANSFER_KEY] = transfer;
        }
      }

      this._respond(page, blocked);
    } finally {
      this._end(pending);
    }
  }

  /**
   * Gives what the server decided for the first URL of the browser, which it reuses instead of running the guards and the
   * preloads again: only when the page transferred it for the same base, path and query, the history entry has no data,
   * and its routes are the ones the table of the browser matches (the classes are loaded by `_commit`).
   *
   * @param url - The first URL.
   * @param data - The data of its history entry.
   * @returns The match and the values preloaded, `undefined` to guard the URL.
   */
  private _transferred(url: URL, data: unknown): Decided | undefined {
    const transfer = data === undefined ? readTransfer(document) : undefined;
    const path = this._pathOf(url)!;
    if (!transfer || transfer.base !== this._base || transfer.path !== path || transfer.search !== url.search) {
      return undefined;
    }

    const records = recordsOf(this._records, transfer.records);
    const match = matchRoutes(this._records, path);
    if (!records || !sameList(records, match.records)) {
      return undefined;
    }

    const preloads = new Map<RouteRecord, Readonly<Record<string, unknown>>>();
    records.forEach((record, i) => {
      const values = transfer.preloads[i];
      if (values) {
        preloads.set(record, values);
      }
    });
    return { match, preloads };
  }

  /**
   * Writes the status of the response of a page rendered on the server, unless its entry did: 404 for an error page of
   * `notFound()`, 500 for another one, 403 for an URL a guard refused, 404 for an URL no route matches, else the `status`
   * of the innermost route matched declaring one, 200 by default.
   *
   * @param page - The page.
   * @param blocked - Whether a guard refused the URL.
   */
  private _respond(page: ServerPage, blocked: boolean): void {
    if (page.status !== undefined) {
      return;
    }

    const { failure, match } = this._state.get();
    if (failure) {
      page.status = isNotFound(failure.error) ? 404 : 500;
    } else if (blocked) {
      page.status = 403;
    } else if (!match.records.length) {
      page.status = 404;
    } else {
      page.status = 200;
      for (let i = match.records.length - 1; i >= 0; i--) {
        const { status } = match.records[i].route;
        if (status !== undefined) {
          page.status = status;
          break;
        }
      }
    }
  }

  /**
   * Tells a navigation is in progress.
   *
   * @param url - Its destination.
   * @param navigationType - How it happens.
   * @returns The navigation in progress, which `_end` takes.
   */
  private _begin(url: URL, navigationType: NavigationType | 'initial'): PendingNavigation {
    const pending: PendingNavigation = { url: url.href, path: this._pathOf(url) ?? '/', navigationType };
    this._navigating.set(pending);
    return pending;
  }

  /**
   * Tells a navigation is over, unless another one superseded it.
   *
   * @param pending - The navigation, as `_begin` gave it.
   */
  private _end(pending: PendingNavigation): void {
    if (this._navigating.get() === pending) {
      this._navigating.set(null);
    }
  }

  /**
   * Navigates to a target: a path from the root of the application (`/users/42`, `users/42?tab=posts`), or a query
   * (`?tab=posts`) or a fragment (`#bio`) of the current path.
   *
   * @param target - The target.
   * @param options - The query added and its handling, the data of the navigation, whether it replaces the current
   *   history entry and whether it happens even to the current URL.
   * @returns A promise fulfilled with how the navigation ended once it did (`error` for an error page shown), rejected
   *   with what a guard threw, the error of the loading of a route, or after too many redirects, when no
   *   `errorComponent` shows it.
   * @throws {TypeError} Before the router starts.
   */
  public navigate(target: string, options: NavigateOptions = {}): Promise<NavigationOutcome> {
    const navigation = this._navigation;
    if (!navigation) {
      throw new TypeError('The router navigates once started, by provideRouter in provideRoot');
    }

    const url = this._resolve(target, options, new URL(this._state.get().href));
    if (!options.force && url.href === this._state.get().href) {
      return Promise.resolve('same-url');
    }

    const ticket = new Ticket(!!options.force, options.viewTransition, options.scroll === 'preserve');
    const finished = finishedOf(navigation.navigate(url.href, {
      state: options.data,
      info: ticket,
      history: options.replace ? 'replace' : 'auto'
    }));
    if (ticket.deferred) {
      return ticket.promise;
    }

    return finished.then(
      (): NavigationOutcome => this._state.get().failure ? 'error' : 'done',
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
    // a path whose query owes nothing to the current one reads no signal: the binding of a link to it never runs again
    const first = target.charCodeAt(0);
    const relative = first === 63 /* ? */ || first === 35 /* # */ || options?.queryHandling === 'merge' || options?.queryHandling === 'preserve';
    const { pathname, search, hash } = this._resolve(target, options, relative ? new URL(this._state.get().href) : undefined);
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
   * Stops following the navigations of the document: `disposeProviders(document)` calls it. A guarding running is
   * abandoned.
   */
  public [Symbol.dispose](): void {
    this._pending?.abort();
    this._pending = undefined;
    this._navigating.set(null);
    this._announcer?.remove();
    this._announcer = undefined;
    // the elements the outlets gave it go with it; the head stays as the last page left it
    this[ELEMENTS].clear();
    this._navigation?.removeEventListener('navigate', this._listener);
    this._navigation = undefined;
  }

  /**
   * Makes the absolute URL of a target.
   *
   * @param target - The target, as `navigate` takes it.
   * @param options - The query added and its handling.
   * @param current - The URL a query or a fragment is relative to, and whose query the handling starts from; none for a
   *   path whose query owes nothing to it.
   * @returns The URL.
   * @throws {TypeError} For a target out of the application: an absolute URL, another origin (`//host`), a path climbing
   *   out of the base. A target an application takes from outside (a `returnTo` of the query) never leaves it.
   */
  private _resolve(target: string, options: HrefOptions | undefined, current: URL | undefined): URL {
    const first = target.charCodeAt(0);
    let url: URL;
    if (first === 63 /* ? */ || first === 35 /* # */) {
      url = new URL(target, current);
    } else {
      url = new URL(target.replace(/^\/+/, ''), this._origin + this._base);
      // a path starting with `//` would be read as a host by whatever resolves it again
      if (this._pathOf(url) === undefined || url.pathname.startsWith('//')) {
        throw new TypeError(`@xaendar/router: the target ${JSON.stringify(target)} is out of the application`);
      }
    }

    url.search = resolveQuery(current?.searchParams, url.searchParams, options?.query, options?.queryHandling).toString();
    return url;
  }

  /**
   * Reads the origin and the base of the application from the document.
   */
  private _readBase(): void {
    // without a `<base href>`, `baseURI` is the URL of the page: the application is at the root of its origin
    const base = new URL(document.querySelector('base[href]') ? document.baseURI : '/', location.href);
    this._origin = base.origin;
    this._base = base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1);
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
   * Intercepts a navigation of the document into the application. It refuses the current URL unless the navigation is
   * forced, a reload or a move in the history. With guards, it shows the URL at once when they all let it go at once;
   * else it prevents the navigation and issues it again once they let it (a move in the history it cannot prevent is
   * guarded while the address bar shows it, then taken back when refused).
   *
   * @param event - The event of the navigation.
   */
  private _onNavigate(event: NavigateEvent): void {
    // a navigation supersedes the guarding running
    this._pending?.abort();
    this._pending = undefined;
    if (!event.canIntercept || event.downloadRequest !== null || event.formData) {
      return;
    }

    const url = new URL(event.destination.url);
    if (this._pathOf(url) === undefined) {
      return;
    }

    const { info, navigationType, signal } = event;
    if (info === REVERT) {
      event.intercept({ focusReset: 'manual', scroll: 'manual' });
      return;
    }

    const data = event.destination.getState();
    if (info instanceof Passed && info.href === url.href) {
      // the navigation guarded, issued again: still the one in progress
      const passed = this._begin(url, this._navigating.get()!.navigationType);
      const types = this._transition(event, info.viewTransition);
      this._intercept(event, url, () => this._commit(url, data, info.force, signal, info, types).finally(() => this._end(passed)), info.keepScroll);
      return;
    }

    const ticket = info instanceof Ticket ? info : undefined;
    const force = !!ticket?.force || navigationType === 'reload';
    // while a move in the history is guarded, the address bar shows it, not the URL of the state
    if (!force && navigationType !== 'traverse' && !this._inPlace && url.href === this._state.get().href) {
      event.preventDefault();
      return;
    }

    const pending = this._begin(url, navigationType);
    const end = (): void => this._end(pending);
    const types = this._transition(event, ticket?.viewTransition);
    if (!this._guarded) {
      this._intercept(event, url, () => this._commit(url, data, force, signal, undefined, types).finally(end), !!ticket?.keepScroll);
      return;
    }

    const controller = this._pending = new AbortController();
    const guarded = attempt(() => this._decide(this._run(navigationType, force, controller.signal), url, data));
    if (!isThenable(guarded) && guarded !== BLOCKED && !guarded.redirected) {
      this._pending = undefined;
      this._intercept(event, url, () => this._commit(url, data, force, signal, guarded, types).finally(end), !!ticket?.keepScroll);
      return;
    }

    if (event.cancelable) {
      event.preventDefault();
      if (ticket) {
        ticket.deferred = true;
      }

      this._settle(guarded, ticket, controller, navigationType, event.destination.key, pending);
      return;
    }

    this._intercept(event, url, () => this._guardInPlace(guarded, url, data, force, signal, controller, types).finally(end));
  }

  /**
   * Tells whether a navigation is animated with a view transition, and with which types.
   *
   * @param event - The event of the navigation.
   * @param asked - What `navigate` asked, `undefined` for the option of the router.
   * @returns The types of its view transition, `undefined` for none.
   */
  private _transition(event: NavigateEvent, asked: boolean | undefined): readonly string[] | undefined {
    if (!(asked ?? this._options.viewTransitions)) {
      return undefined;
    }

    const type = event.navigationType;
    if (type !== 'traverse') {
      return [`xd-${type}`];
    }

    return [`xd-${type}`, event.destination.index < this._navigation!.currentEntry!.index ? 'xd-back' : 'xd-forward'];
  }

  /**
   * Intercepts a navigation, scrolling once its page is shown, as `_show` does.
   *
   * @param event - The event of the navigation.
   * @param url - Its destination.
   * @param commit - Shows its page.
   * @param keepScroll - Whether it keeps the scroll position of the page (`scroll: 'preserve'`).
   */
  private _intercept(event: NavigateEvent, url: URL, commit: () => Promise<void>, keepScroll = false): void {
    event.intercept({ scroll: 'manual', handler: () => this._show(event, url, commit, keepScroll) });
  }

  /**
   * Shows the page of a navigation, then, unless it showed nothing new (superseded, taken back, redirected), scrolls
   * once the outlets updated and announces the page. A move in the history and a reload get the scroll the browser
   * restores; a fragment, the element of its `id`, found in the open shadow roots too; anything else, the top of the
   * page (or the fragment the browser finds, a named anchor); nothing with `scroll: 'preserve'`. The page is announced when the path changed, or an error
   * page was shown or left: by its title when the routes give one or the page changed it, else by its path.
   *
   * N.B. In the handler: once the handlers of a navigation settle, `event.scroll()` throws.
   *
   * @param event - The event of the navigation.
   * @param url - Its destination.
   * @param commit - Shows its page.
   * @param keepScroll - Whether it keeps the scroll position of the page.
   * @returns A promise fulfilled once over.
   */
  private async _show(event: NavigateEvent, url: URL, commit: () => Promise<void>, keepScroll: boolean): Promise<void> {
    const from = this._state.get();
    const titled = document.title;
    if (from !== INITIAL_STATE && this._options.announce !== false && !this._announcer) {
      // in the document before it speaks, which a live region needs
      const announcer = this._announcer = document.createElement('div');
      announcer.setAttribute('aria-live', 'polite');
      announcer.setAttribute('aria-atomic', 'true');
      announcer.style.cssText = VISUALLY_HIDDEN;
      document.body.append(announcer);
    }

    await commit();
    const state = this._state.get();
    if (event.signal.aborted || state === from) {
      return;
    }

    // the outlets update in a microtask queued when the state changed
    await Promise.resolve();
    // `scroll: 'preserve'` leaves the reader where they are: a switch of language, a tab or a filter in the query
    if (!keepScroll) {
      const id = decodeFragment(url.hash.slice(1));
      const target = event.navigationType !== 'traverse' && event.navigationType !== 'reload' && id ? findById(document, id) : null;
      if (target) {
        target.scrollIntoView();
      } else {
        event.scroll();
      }
    }

    // another page: another path, or an error page shown or gone
    if (this._announcer && (state.path !== from.path || !state.failure !== !from.failure)) {
      // the title of the page shown, when the routes give it or the page changed it; never the one of the page left
      this._announcer.textContent = document.title && (this.title() !== undefined || document.title !== titled) ? document.title : state.path;
    }
  }

  /**
   * Ends a navigation prevented to be guarded once its guards answer: issues it again (to the URL it was redirected
   * to, if so) or tells its ticket it was refused.
   *
   * @param guarded - What the guards answer.
   * @param ticket - The ticket of the navigation, for the ones `navigate` asked for.
   * @param controller - Aborted when another navigation supersedes it.
   * @param type - The type of the navigation.
   * @param key - The key of the history entry a move in the history goes to.
   * @param pending - The navigation in progress, which it ends.
   */
  private _settle(guarded: MaybeAsync<Allowed | typeof BLOCKED>, ticket: Ticket | undefined, controller: AbortController, type: NavigationType, key: string, pending: PendingNavigation): void {
    const { signal } = controller;
    const end = (): void => this._end(pending);
    signal.addEventListener('abort', () => {
      ticket?.settle('cancelled');
      end();
    }, { once: true });
    Promise.resolve(guarded).then(
      result => {
        if (signal.aborted) {
          return;
        }

        this._pending = undefined;
        if (result === BLOCKED) {
          ticket?.settle('blocked');
          end();
          return;
        }

        const navigation = this._navigation!;
        const info = new Passed(result, ticket?.viewTransition, ticket?.keepScroll);
        let finished: Promise<NavigationHistoryEntry>;
        if (result.redirected) {
          finished = finishedOf(navigation.navigate(result.url.href, { state: result.data, history: result.replace ? 'replace' : 'push', info }));
        } else if (type === 'reload') {
          finished = finishedOf(navigation.reload({ state: result.data, info }));
        } else if (type === 'traverse') {
          finished = this._traverseAgain(key, info, pending);
        } else {
          finished = finishedOf(navigation.navigate(result.url.href, { state: result.data, history: type === 'replace' ? 'replace' : 'push', info }));
        }

        finished.then(
          () => ticket?.settle(this._state.get().failure ? 'error' : result.redirected ? 'redirected' : 'done'),
          (error: unknown) => {
            if (isCancellation(error)) {
              ticket?.settle('cancelled');
            } else {
              // the browser reports the error of a navigation no ticket waits for
              ticket?.fail(error);
            }
          }
        ).finally(end);
      },
      (error: unknown) => {
        if (signal.aborted) {
          return;
        }

        this._pending = undefined;
        end();
        if (ticket) {
          ticket.fail(error);
        } else {
          reportError(error);
        }
      }
    );
  }

  /**
   * Moves to an entry of the history again, for a move the router prevented to guard it: once more in the next task
   * when the key is refused, unless another navigation began meanwhile.
   *
   * N.B. Chromium refuses every key to `traverseTo` (`InvalidStateError`) in the task preventing a `traverse`, in which
   * guards settling at once answer: the move would be lost.
   *
   * @param key - The key of the entry.
   * @param info - The info of the move.
   * @param pending - The navigation in progress, no longer `navigating()` once another one began.
   * @returns The promise of its end, rejected with an `AbortError` once superseded.
   */
  private _traverseAgain(key: string, info: Passed, pending: PendingNavigation): Promise<NavigationHistoryEntry> {
    const navigation = this._navigation!;
    return finishedOf(navigation.traverseTo(key, { info })).catch((error: unknown) => {
      if ((error as { name?: unknown } | null)?.name !== 'InvalidStateError') {
        throw error;
      }

      return new Promise<NavigationHistoryEntry>((resolve, reject) => {
        setTimeout(() => {
          if (this._navigating.get() !== pending) {
            reject(new DOMException('Superseded', 'AbortError'));
            return;
          }

          finishedOf(navigation.traverseTo(key, { info })).then(resolve, reject);
        });
      });
    });
  }

  /**
   * Guards a move in the history the router could not prevent, the address bar showing it meanwhile: shows it once
   * the guards let it, else takes the URL back to the one shown, or replaces the entry with the URL it was redirected
   * to.
   *
   * @param guarded - What the guards answer.
   * @param url - The URL moved to.
   * @param data - The data of its entry.
   * @param force - Whether the elements of the routes are created again.
   * @param signal - Aborted when another navigation supersedes the move.
   * @param controller - Aborts the guarding when another navigation supersedes it.
   * @param transition - The types of its view transition, `undefined` for none.
   * @returns A promise fulfilled once over.
   */
  private async _guardInPlace(guarded: MaybeAsync<Allowed | typeof BLOCKED>, url: URL, data: unknown, force: boolean, signal: AbortSignal, controller: AbortController, transition: readonly string[] | undefined): Promise<void> {
    this._inPlace = controller;
    try {
      const result = await guarded;
      if (controller.signal.aborted) {
        return;
      }

      this._pending = undefined;
      if (result === BLOCKED) {
        this._revert();
      } else if (result.redirected) {
        finishedOf(this._navigation!.navigate(result.url.href, { state: result.data, history: 'replace', info: new Passed(result) })).catch(ignore);
      } else {
        await this._commit(url, data, force, signal, result, transition);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        this._pending = undefined;
        reportError(error);
        this._revert();
      }
    } finally {
      if (this._inPlace === controller) {
        this._inPlace = undefined;
      }
    }
  }

  /**
   * Takes the URL back to the one shown, after its guards refused a move in the history: to its entry, else (no longer
   * in the history) by replacing the current one.
   */
  private _revert(): void {
    const navigation = this._navigation!;
    const { key, href, data } = this._state.get();
    finishedOf(navigation.traverseTo(key!, { info: REVERT })).catch((error: unknown) => {
      if ((error as { name?: unknown } | null)?.name === 'InvalidStateError') {
        finishedOf(navigation.navigate(href, { state: data, history: 'replace', info: REVERT })).catch(ignore);
      }
    });
  }

  /**
   * Starts the guarding of a navigation.
   *
   * @param type - The type of the navigation.
   * @param force - Whether the elements of the routes are created again.
   * @param signal - Aborted when another navigation supersedes it.
   * @returns The guarding.
   */
  private _run(type: NavigationType | 'initial', force: boolean, signal: AbortSignal): Run {
    return {
      type,
      force,
      signal,
      from: this._state.get(),
      deactivated: new Set(),
      hops: [],
      replace: type === 'replace' || type === 'reload' || type === 'initial'
    };
  }

  /**
   * Calls the guards of a navigation to an URL: the `canMatch` ones of the routes its path reaches, the `canDeactivate`
   * ones of the routes it leaves (the innermost first), then the `canActivate` ones of the routes it enters (the
   * outermost first), following the redirects. None for a change of the query or the fragment alone.
   *
   * @param run - The guarding.
   * @param url - The URL.
   * @param data - The data of its entry.
   * @returns What the guards answer, the error page of the route failing included: at once while they all answer at
   *   once, else a promise.
   * @throws What a `canDeactivate` guard throws, and what a route throws when none of its routes nor the options give
   *   an `errorComponent`.
   */
  private _decide(run: Run, url: URL, data: unknown): MaybeAsync<Allowed | typeof BLOCKED> {
    return rescue(() => this._guard(run, url, data), (error): Allowed => {
      if (!(error instanceof Blamed)) {
        throw error;
      }

      const { match, failure } = this._failure(error);
      return { url, data, match, preloads: NO_PRELOADS, failure, force: run.force, redirected: run.hops.length > 0, replace: run.replace };
    });
  }

  /**
   * Finds the error page of a failure: the `errorComponent` of the route to blame or of the closest route holding it
   * that declares one, else the one of the options.
   *
   * @param blamed - What was thrown, with the route.
   * @returns The match, ending with the route declaring the error page (empty for the options'), and the error page.
   * @throws What was thrown, when no route nor the options give an `errorComponent`.
   */
  private _failure(blamed: Blamed): Decided & { readonly failure: ErrorView } {
    let boundary = blamed.record;
    while (boundary && !boundary.route.errorComponent) {
      boundary = boundary.parent;
    }

    const component = boundary ? boundary.route.errorComponent : this._options.errorComponent;
    if (!component) {
      throw blamed.error;
    }

    const records: RouteRecord[] = [];
    for (let record = boundary; record; record = record.parent) {
      records.unshift(record);
    }

    return { match: { records, params: blamed.params }, preloads: NO_PRELOADS, failure: new ErrorView(boundary, component, blamed.error) };
  }

  /**
   * Calls the guards of a navigation, as `_decide` describes, without the error pages.
   *
   * @param run - The guarding.
   * @param url - The URL.
   * @param data - The data of its entry.
   * @returns What the guards answer.
   * @throws What a guard or a preload throws, with its route, and after too many redirects.
   */
  private _guard(run: Run, url: URL, data: unknown): MaybeAsync<Allowed | typeof BLOCKED> {
    const path = this._pathOf(url)!;
    const { from } = run;
    // nothing is shown before the first navigation, whatever the path of the initial state, nor for a first URL out of
    // the base, whose path `/` is no path of the application; an error page shown is tried again, whatever changed
    if (!run.force && from !== INITIAL_STATE && !from.failure && path === from.path && this._pathOf(new URL(from.href)) !== undefined) {
      return { url, data, match: from.match, preloads: from.preloads, force: false, redirected: run.hops.length > 0, replace: run.replace };
    }

    // what every guard and preload of the navigation gets alike is made once, at the first one called
    let target: string | undefined;
    let query: Readonly<Record<string, string>>;
    let left: GuardContext['from'];
    const context = (route: Route, params: Readonly<Record<string, string>>): GuardContext => ({
      url: target ??= path + url.search + url.hash,
      path,
      params,
      query: query ??= firstValues(url.search),
      data,
      from: left ??= { url: from.path + from.search + from.hash, path: from.path, params: from.match.params },
      navigationType: run.type,
      route,
      inject: this._inject,
      signal: run.signal
    });
    const matched = matchGuarded(this._records, path, (record, params) => blame(record, params, () => this._sequence(record.canMatch.map(guard => () => guard(context(record.route, params))), run.signal)));
    return andThen(matched, match => {
      if (match instanceof Redirection) {
        return this._redirect(run, url, data, match.target, match.static);
      }

      const { records, params } = match;
      const previous = from.match.records;
      let first = 0;
      if (!run.force && !from.failure) {
        while (first < records.length && first < previous.length && records[first] === previous[first]) {
          first++;
        }
      }

      const checks: (() => MaybeAsync<GuardResult>)[] = [];
      for (let i = previous.length - 1; i >= first; i--) {
        const record = previous[i];
        if (record.canDeactivate.length && !run.deactivated.has(record)) {
          for (const guard of record.canDeactivate) {
            // a guard redirecting lets the route go: the redirect leaves it too
            checks.push(() => andThen(guard(this[ELEMENTS].get(record), context(record.route, params)), answer => {
              if (typeof answer !== 'boolean') {
                run.deactivated.add(record);
              }

              return answer;
            }));
          }

          checks.push(() => {
            run.deactivated.add(record);
            return true;
          });
        }
      }

      for (let i = first; i < records.length; i++) {
        const record = records[i];
        for (const guard of record.canActivate) {
          checks.push(() => blame(record, params, () => guard(context(record.route, params))));
        }
      }

      return andThen(this._sequence(checks, run.signal), answer => {
        if (answer === true) {
          return andThen(this._preload(run, match, first, (record: RouteRecord) => context(record.route, params)), (preloads): Allowed => (
            { url, data, match, preloads, force: run.force, redirected: run.hops.length > 0, replace: run.replace }
          ));
        }

        return answer === false ? BLOCKED : this._redirect(run, url, data, answer, false);
      });
    });
  }

  /**
   * Loads the values the routes of a match preload, all at once: the routes entered, and the routes kept whose
   * parameters (of their segments and of their parents') changed, or all with `force` and reloads; the other routes keep
   * the values they preloaded.
   *
   * @param run - The guarding.
   * @param match - The match.
   * @param first - The index of the first record entered.
   * @param context - Makes the context of the preloads of a record.
   * @returns The values preloaded by record: at once when none runs or all answer at once, else a promise.
   */
  private _preload(run: Run, match: RouteMatch, first: number, context: (record: RouteRecord) => GuardContext): MaybeAsync<Preloaded> {
    const { from } = run;
    const preloads = new Map<RouteRecord, Readonly<Record<string, unknown>>>();
    const pending: Promise<unknown>[] = [];
    // the parameters of a route are the ones of its segments and of its parents'
    let kept = true;
    try {
      match.records.forEach((record, index) => {
        for (const segment of record.segments) {
          if (segment.charCodeAt(0) === 58 /* : */) {
            const name = segment.slice(1);
            kept &&= match.params[name] === from.match.params[name];
          }
        }

        if (!record.preload.length) {
          return;
        }

        const previous = from.preloads.get(record);
        if (previous && index < first && kept) {
          preloads.set(record, previous);
          return;
        }

        const values: Record<string, unknown> = {};
        const given = context(record);
        for (const [key, preload] of record.preload) {
          const value = blame(record, match.params, () => preload(given));
          if (isThenable(value)) {
            pending.push(Promise.resolve(value).then(result => {
              values[key] = result;
            }));
          } else {
            values[key] = value;
          }
        }

        preloads.set(record, values);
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

  /**
   * Calls guards one after the other, until one answers anything but `true`, none once the guarding is superseded.
   *
   * @param checks - The guards, bound to their arguments.
   * @param signal - Aborted when the guarding is superseded.
   * @param from - The index of the first one called.
   * @returns `true` when they all let the navigation go, else the first other answer, or a promise of it.
   * @throws {@link ABORTED} once the guarding is superseded.
   */
  private _sequence(checks: readonly (() => MaybeAsync<GuardResult>)[], signal: AbortSignal, from = 0): MaybeAsync<GuardResult> {
    for (let i = from; i < checks.length; i++) {
      if (signal.aborted) {
        throw ABORTED;
      }

      const answer = checks[i]();
      if (isThenable(answer)) {
        return Promise.resolve(answer).then(result => result === true ? this._sequence(checks, signal, i + 1) : result);
      }

      if (answer !== true) {
        return answer;
      }
    }

    return true;
  }

  /**
   * Guards the URL a navigation is redirected to.
   *
   * @param run - The guarding.
   * @param url - The URL redirected.
   * @param data - Its data, kept by a `redirectTo`.
   * @param target - The target: a `redirectTo` with its parameters, or what a guard answered.
   * @param isStatic - Whether it comes from a `redirectTo`, which keeps the query, the fragment and the data.
   * @returns What the guards of the target answer.
   * @throws {Error} After too many redirects.
   */
  private _redirect(run: Run, url: URL, data: unknown, target: string | RedirectCommand, isStatic: boolean): MaybeAsync<Allowed | typeof BLOCKED> {
    const { hops } = run;
    hops.push(this._pathOf(url)! + url.search);
    let next: URL;
    let nextData: unknown;
    try {
      next = typeof target === 'string' ? this._resolve(target, undefined, url) : this._resolve(target.path, target.options, url);
    } catch (error) {
      // a redirect out of the application is an error of the routes: the error page of the options, never a location
      throw new Blamed(undefined, error, {});
    }

    if (typeof target === 'string') {
      nextData = isStatic ? data : undefined;
      if (isStatic) {
        next.search ||= url.search;
        next.hash ||= url.hash;
      }
    } else {
      nextData = target.options?.data;
      run.replace ||= !!target.options?.replace;
    }

    if (hops.length > MAX_REDIRECTS) {
      // no route to blame: the error page of the options only
      throw new Blamed(undefined, new Error(`The routes redirect in a loop: ${hops.join(' -> ')} -> ${this._pathOf(next)! + next.search}`), {});
    }

    return this._decide(run, next, nextData);
  }

  /**
   * Shows an URL once the classes of the routes it matches are loaded, unless the navigation is cancelled meanwhile.
   *
   * @param url - The URL.
   * @param data - The data of its history entry.
   * @param force - Whether the elements of the routes are created again.
   * @param signal - Aborted when the navigation is cancelled, absent for the first.
   * @param guarded - The match its guards passed, the values its routes preloaded and the error page shown, matched here
   *   for a table without guards nor preloads.
   * @param transition - The types of the view transition animating it, `undefined` for none: none either for the first
   *   URL, nor in a browser without view transitions.
   * @returns A promise fulfilled once shown (the error page of a route whose loading failed included), or cancelled.
   * @throws {Error} What a loading threw, when no route nor the options give an `errorComponent`.
   */
  private async _commit(url: URL, data: unknown, force: boolean, signal?: AbortSignal, guarded?: Decided, transition?: readonly string[]): Promise<void> {
    const path = this._pathOf(url) ?? '/';
    let match = guarded?.match ?? matchRoutes(this._records, path);
    let failure = guarded?.failure;
    // the route declaring the error page shows it, not its element
    const loaded = failure?.record ? match.records.slice(0, -1) : match.records;
    const previous = this._state.get();
    const loadings = await Promise.allSettled(loaded.map(record => record.load()));
    // the first URL has no signal: it is superseded once another navigation set the state, or the router is disposed
    if (signal ? signal.aborted : this._state.get() !== previous || (!this._server && !this._navigation)) {
      return;
    }

    const failed = loadings.findIndex(loading => loading.status === 'rejected');
    if (failed !== -1) {
      ({ match, failure } = this._failure(new Blamed(loaded[failed], (loadings[failed] as PromiseRejectedResult).reason, match.params)));
    }

    const show = (): void => {
      // a view transition calls it later: a navigation superseded meanwhile shows nothing
      if (!signal?.aborted) {
        this._apply(url, path, data, match, failure, force, guarded);
      }
    };
    if (!transition || previous === INITIAL_STATE || typeof document.startViewTransition !== 'function') {
      show();
      return;
    }

    // the outlets update in a microtask queued when the state changes, before the new state is captured
    const update = (): Promise<void> => Promise.resolve(show());
    const viewTransition = typeof ViewTransition === 'function' && 'types' in ViewTransition.prototype
      ? document.startViewTransition({ update, types: [...transition] })
      : document.startViewTransition(update);
    // skipped (another one starts, the page is hidden), it rejects them: the page is shown all the same
    viewTransition.ready.catch(ignore);
    viewTransition.finished.catch(ignore);
    await viewTransition.updateCallbackDone;
  }

  /**
   * Sets the state of a navigation shown, and writes its title to the document.
   *
   * @param url - The URL.
   * @param path - Its path.
   * @param data - The data of its history entry.
   * @param match - What it shows.
   * @param failure - The error page shown.
   * @param force - Whether the elements of the routes are created again.
   * @param guarded - The values its routes preloaded.
   */
  private _apply(url: URL, path: string, data: unknown, match: RouteMatch, failure: ErrorView | undefined, force: boolean, guarded: Decided | undefined): void {
    const { reloads } = this._state.get();
    this._state.set({
      href: url.href,
      path,
      search: url.search,
      hash: url.hash,
      data,
      match,
      preloads: failure ? NO_PRELOADS : guarded?.preloads ?? NO_PRELOADS,
      reloads: force ? reloads + 1 : reloads,
      key: this._navigation?.currentEntry?.key,
      failure
    });
    const title = this.title();
    if (title !== undefined) {
      const text = this._options.title ? this._options.title(title) : title;
      // on the server, the title of the response, written into the template
      if (this._server) {
        this._server.title = text;
      } else {
        document.title = text;
      }
    }

    const head = this._options.head?.({ path, params: this.params(), query: this.query(), preloaded: this.preloaded(), matches: this.matches(), title });
    if (head) {
      this._writeHead(head);
    }
  }

  /**
   * Writes the head of a page: into the page on the server, else into the document, each link or meta in place of the
   * element of `document.head` with its key (the first one not taken by another), else appended, the ones written for
   * the page before and not given again removed. The element keeps the attributes given only, as the server writes it;
   * one already holding them is left as it is (the head of the server, hydrated).
   *
   * @param head - The head given by `RouterOptions.head`.
   */
  private _writeHead({ lang, links, meta }: PageHead): void {
    if (this._server) {
      if (lang !== undefined) {
        this._server.lang = lang;
      }

      if (links) {
        this._server.links = links;
      }

      if (meta) {
        this._server.meta = meta;
      }

      return;
    }

    if (lang !== undefined && document.documentElement.lang !== lang) {
      document.documentElement.lang = lang;
    }

    const written = new Set<Element>();
    const claim = (tag: 'link' | 'meta', key: string, keyOf: (element: Element) => string | undefined, attributes: readonly (readonly [string, string | undefined])[]): void => {
      let element = Array.from(document.head.getElementsByTagName(tag)).find(candidate => !written.has(candidate) && keyOf(candidate) === key);
      if (!element) {
        element = document.createElement(tag);
        document.head.append(element);
      }

      // The element holds what the page gives and nothing else, as the server writes it: no type, sizes nor media left
      for (const { name } of Array.from(element.attributes)) {
        if (!attributes.some(([given, value]) => given === name && value !== undefined)) {
          element.removeAttribute(name);
        }
      }

      for (const [name, value] of attributes) {
        if (value !== undefined && element.getAttribute(name) !== value) {
          element.setAttribute(name, value);
        }
      }

      written.add(element);
    };

    for (const { rel, href, hreflang } of links ?? []) {
      claim('link', linkKey(rel, hreflang ?? null), linkKeyOf, [['rel', rel], ['href', href], ['hreflang', hreflang]]);
    }

    for (const { name, property, content } of meta ?? []) {
      const attributes: [string, string | undefined][] = name === undefined ? [['property', property ?? '']] : [['name', name]];
      // A meta of the page has a name or a property, `''` when it gives neither
      claim('meta', metaKey(name ?? null, property ?? '')!, metaKeyOf, [...attributes, ['content', content]]);
    }

    for (const element of this._head) {
      if (!written.has(element)) {
        element.remove();
      }
    }

    this._head = written;
  }
}

/**
 * The key of a link: its relation and its language, compared without case as the browser does.
 *
 * @param rel - Its `rel`.
 * @param hreflang - Its `hreflang`, `null` without.
 * @returns The key.
 */
function linkKey(rel: string, hreflang: string | null): string {
  return `${rel.trim().toLowerCase()} ${hreflang?.trim().toLowerCase() ?? ''}`;
}

/**
 * The key of a `<link>` of the document.
 *
 * @param element - The element.
 * @returns Its key, `undefined` without `rel`.
 */
function linkKeyOf(element: Element): string | undefined {
  const rel = element.getAttribute('rel');
  return rel === null ? undefined : linkKey(rel, element.getAttribute('hreflang'));
}

/**
 * The key of a meta: its name, compared without case, else its property.
 *
 * @param name - Its `name`, `null` without.
 * @param property - Its `property`, `null` without.
 * @returns The key, `undefined` with neither (a `charset`, an `http-equiv`).
 */
function metaKey(name: string | null, property: string | null): string | undefined {
  if (name !== null) {
    return `name ${name.trim().toLowerCase()}`;
  }

  return property === null ? undefined : `property ${property.trim()}`;
}

/**
 * The key of a `<meta>` of the document.
 *
 * @param element - The element.
 * @returns Its key.
 */
function metaKeyOf(element: Element): string | undefined {
  return metaKey(element.getAttribute('name'), element.getAttribute('property'));
}
