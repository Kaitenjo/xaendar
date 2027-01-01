import { inject } from '@xaendar/di';
import { deepActiveElement, membersOf } from '@xaendar/internals/dom';
import { ROUTER_OPTIONS } from '../../tokens/router-options.token';
import { ROUTES } from '../../tokens/routes.token';
import type { Getter } from '../../types/getter.type';
import type { GuardTrace } from '../../types/guard-trace.type';
import type { GuardContext, GuardInject, MaybeAsync } from '../../types/guard.type';
import type { HrefOptions } from '../../types/href-options.type';
import type { NavigateOptions } from '../../types/navigate-options.type';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { PageResponse } from '../../types/page-response.type';
import type { PendingNavigation } from '../../types/pending-navigation.type';
import type { RouteMatch } from '../../types/route-match.type';
import type { ActiveTarget, ProposedTarget, RouteTarget } from '../../types/route-path.type';
import type { Route } from '../../types/route.type';
import type { ServerPage } from '../../types/server-page.type';
import type { RouteTitle } from '../../types/title-context.type';
import type { Untracked } from '../../types/untracked.type';
import { SERVER } from '../../utils/build-flags/build-flags.utils';
import { DEV, warnIgnored, warnUnmatched } from '../../utils/dev/dev.utils';
import { sameList, sameListRecord, sameRecord } from '../../utils/equality/equality.utils';
import { autofocus, focusOn, startFrom } from '../../utils/focus/focus.utils';
import { DOT_SEGMENT, encodePath, matchRoutes, pathUnder } from '../../utils/match/match.utils';
import { rescue } from '../../utils/maybe-async/maybe-async.utils';
import { isNotFound } from '../../utils/not-found/not-found.utils';
import { allValues, firstValues, resolveQuery } from '../../utils/query/query.utils';
import { relativeHref } from '../../utils/relative-href/relative-href.utils';
import { recordsOf, type RouteRecord } from '../route-record/route-record.model';

/**
 * The state of the router after a navigation: one object per navigation, the values the getters read derived from it.
 */
export type RouterState = {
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
   * How many navigations created the elements of the routes again (`force`).
   */
  readonly reloads: number;
  /**
   * The error page shown in place of the routes failing, `undefined` when none failed.
   */
  readonly failure: ErrorView | undefined;
};

/**
 * The values the routes of a match preloaded, by record: the records without preload have none.
 */
export type Preloaded = ReadonlyMap<RouteRecord, Readonly<Record<string, unknown>>>;

/**
 * What a navigation shows once its guards let it: the match and the values its routes preloaded.
 */
export type Decided = {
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
export const NO_PRELOADS: Preloaded = /* @__PURE__ */ new Map();

/**
 * What is shown where no route was let in or asked for: before the first page, for an URL its guards refuse or out of the
 * base. Its match is not `NO_MATCH`, the one of a path no route matches: the same path may show a route the next time.
 */
export const NOTHING: Decided = /* @__PURE__ */ Object.freeze({ match: /* @__PURE__ */ Object.freeze({ records: [], levels: [], params: {} }), preloads: NO_PRELOADS });

/**
 * Gives the routes whose elements a navigation shows: the ones matched, but the one whose error page takes the place of
 * its element.
 *
 * @param decided - What the navigation shows.
 * @returns Their match.
 */
export function shownIn({ match, failure }: Decided): RouteMatch {
  return failure?.record ? { ...match, records: match.records.slice(0, -1) } : match;
}

/**
 * The most redirects a navigation follows: past it, the routes redirect in a loop.
 */
export const MAX_REDIRECTS = 10;

/**
 * The `info` of a navigation `router.navigate` asks for: whether it is forced, and how it ended once the router guarded
 * it, which the promise of `navigate` gives instead of the end of the navigation it prevented.
 */
export class Ticket {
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
export class Passed implements Decided {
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
   * The title of the page while it is shown, `undefined` for none.
   */
  public readonly title: string | RouteTitle | undefined;

  /**
   * Creates the error page of a failure.
   *
   * @param record - The record of the route declaring the `errorComponent`, `undefined` for the options'.
   * @param component - The class of the element shown.
   * @param error - What was thrown.
   * @param title - The title of the page while it is shown, `undefined` for none.
   */
  constructor(record: RouteRecord | undefined, component: CustomElementConstructor, error: unknown, title: string | RouteTitle | undefined) {
    this.record = record;
    this.component = component;
    this.error = error;
    this.title = title;
  }
}

/**
 * What a guard, a preload or a loading of a route threw, with the route: the error page shown is the one of the route or
 * of the closest route holding it that declares one.
 */
export class Blamed {
  /**
   * The record of the route, `undefined` when no route is to blame (redirects in a loop).
   */
  public readonly record: RouteRecord | undefined;
  /**
   * What was thrown.
   */
  public readonly error: unknown;
  /**
   * The parameters matched, down to each route.
   */
  public readonly levels: RouteMatch['levels'];

  /**
   * Blames a route for an error.
   *
   * @param record - The record of the route, `undefined` for none.
   * @param error - What was thrown.
   * @param levels - The parameters matched, down to each route.
   */
  constructor(record: RouteRecord | undefined, error: unknown, levels: RouteMatch['levels']) {
    this.record = record;
    this.error = error;
    this.levels = levels;
  }
}

/**
 * The `info` of the navigations taking the URL back to the one of the page shown (see `_revert`): the router shows
 * nothing new.
 */
export const REVERT = /* @__PURE__ */ Object.freeze({ revert: true });

/**
 * Thrown by the guards of a navigation another one superseded: none is called once it is.
 */
export const ABORTED = /* @__PURE__ */ Object.freeze({ aborted: true });

/**
 * Calls a function of a route, blaming the route for what it throws or rejects with (a superseded guarding excepted).
 *
 * @param record - The record of the route.
 * @param levels - The parameters matched, down to each route.
 * @param call - The function.
 * @returns What it returns.
 * @throws {Blamed} What it throws, with the route.
 */
export function blame<Value>(record: RouteRecord, levels: RouteMatch['levels'], call: () => MaybeAsync<Value>): MaybeAsync<Value> {
  return rescue(call, error => {
    throw error === ABORTED ? error : new Blamed(record, error, levels);
  });
}

/**
 * What the guards of a navigation answered: refused.
 */
export const BLOCKED = 'blocked';

/**
 * What the guards of a navigation answered: let go, possibly to another URL.
 */
export type Allowed = Decided & {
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
  /**
   * Whether the document is loaded at the URL, which the router never routes, were it a path of its base: a guard
   * redirects out of the application (`ExternalRedirect`), or a redirect leads to a path left to the server.
   */
  readonly external?: boolean;
};

/**
 * The guarding of a navigation: what it started from, and what its redirects carry from one URL to the next.
 */
export type Run = {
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
   * The `id` of the history entry a move in the history goes to, `undefined` for any other navigation.
   */
  readonly entry: string | undefined;
  /**
   * Whether the navigation, once redirected, replaces the current history entry.
   */
  replace: boolean;
  /**
   * The status of the response redirecting, on the server: the one its redirects all give, `undefined` for 302.
   */
  status?: number;
  /**
   * What the routes it shows preload, by record, once their preloads are called: an error page shown inside a route
   * waits for the values of that route instead of preloading them twice.
   */
  readonly loads: Map<RouteRecord, Loading>;
};

/**
 * The values a route preloads.
 */
export type Loading = {
  /**
   * The values, by key: the ones there already.
   */
  readonly values: Readonly<Record<string, unknown>>;
  /**
   * What the other ones wait for.
   */
  readonly waited: readonly Promise<unknown>[];
};

/**
 * Makes the context of a guard or of a preload of a route, given its record, the parameters down to it and, once the whole
 * path matches, the records matched. A `canDeactivate` guard is given the parameters of the destination, and the ones
 * down to its route in the page left.
 */
export type ContextOf = (record: RouteRecord, params: Readonly<Record<string, string>>, matched?: readonly RouteRecord[], left?: Readonly<Record<string, string>>) => GuardContext;

/**
 * Calls a function, turning what it throws into a rejected promise.
 *
 * @param call - The function.
 * @returns What it returns, or a promise rejected with what it throws.
 */
export function attempt<Value>(call: () => MaybeAsync<Value>): MaybeAsync<Value> {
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
export function isCancellation(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'AbortError' || name === 'InvalidStateError';
}

/**
 * Does nothing: ignores the rejection of the navigations whose end the router does not wait for.
 */
export function ignore(): void {
  // nothing
}

/**
 * Gives the promise of the end of a navigation, its commit's rejection handled: the browser reports a rejected promise
 * of a navigation nothing reads (a navigation prevented to be guarded, superseded).
 *
 * N.B. The lib of TypeScript types the promises as optional, which the Navigation API always gives.
 *
 * N.B. In a private window of Safari 26 they never fulfil for a `navigate` inside the document (see {@link Untracked}):
 * its end is then the `navigatesuccess` event, which the browser fires right before `finished` everywhere else. Only for
 * a navigation the router intercepted, which `transition` tells: the event is never the one of a navigation prevented,
 * or of a document loading (a file downloaded, which leaves the page where it is).
 *
 * @param result - The promises of the navigation.
 * @param navigation - The Navigation API of the document, for a `navigate`.
 * @returns The promise of its end.
 */
export function finishedOf(result: NavigationResult, navigation?: Navigation): Promise<unknown> {
  result.committed!.catch(ignore);
  if (!navigation?.transition) {
    return result.finished!;
  }

  const finished = new Promise((resolve, reject) => {
    navigation.addEventListener('navigatesuccess', resolve, { once: true });
    result.finished!.then(resolve, reject);
  });
  finished.catch(ignore);
  return finished;
}

/**
 * Waits for the next task.
 *
 * @returns A promise fulfilled in the next task.
 */
export function nextTask(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve));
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
 * The key of the updates the outlets notified of a change ask for, until they run: written by `<xd-router-outlet>`, run
 * by the router once it set the state of a navigation.
 */
export const UPDATES: unique symbol = Symbol('updates');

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
 * The key of the method scrolling to the element of the fragment of the first URL once it exists, or giving the focus to
 * the one with `autofocus`: called by `<xd-router-outlet>` only, each time it shows an element.
 */
export const ANCHOR: unique symbol = Symbol('anchor');

/**
 * The key of the method starting the router from the document whose root starts it, which `provideRouter` calls: out of
 * the public API, `start()` starting it from the document of the window.
 */
export const START: unique symbol = Symbol('start');

/**
 * The key of the getter of the state after the last navigation, for the functions of the package.
 */
export const SHOWN: unique symbol = Symbol('shown');

/**
 * The key of the method loading ahead what an URL shows: called by `prefetch()` only.
 */
export const PREFETCH: unique symbol = Symbol('prefetch');

/**
 * The key of the method giving an outlet the injector of the route it shows: defined by `withRouteProviders()` only,
 * called by `<xd-router-outlet>` each time it shows a route, adopts an element or is inserted again.
 */
export const PROVIDE: unique symbol = Symbol('provide');

/**
 * The key of the method keeping the page an outlet leaves and giving back the one it kept for the route shown: defined
 * by `withKeepAlive()` only, called by `<xd-router-outlet>` before it empties itself.
 */
export const SWAP: unique symbol = Symbol('swap');

/**
 * The key of the method destroying the pages kept: defined by `withKeepAlive()` only, called by `dropKeptPages()`.
 */
export const DROP: unique symbol = Symbol('drop');

/**
 * The key of the method destroying the pages kept by the outlets gone: defined by `withKeepAlive()` only, called by
 * `<xd-router-outlet>` as it leaves the document.
 */
export const SWEEP: unique symbol = Symbol('sweep');

/**
 * An outlet as `withKeepAlive()` sees it.
 */
export type KeepingOutlet = HTMLElement & {
  /**
   * The count of the navigations creating the elements again when it showed its element.
   */
  reloads: number;
};

/**
 * Tells whether a route of a table, or one nested in it, declares something.
 *
 * @param records - The records of the routes.
 * @param declares - Whether a route does.
 * @returns `true` when one does.
 */
function anyDeclares(records: readonly RouteRecord[], declares: (record: RouteRecord) => boolean): boolean {
  return records.some(record => declares(record) || anyDeclares(record.children, declares));
}

/**
 * Makes the error of a table declaring what only a feature runs, not given to `provideRouter`.
 *
 * @param declared - What the routes declare.
 * @param feature - The name of the feature.
 * @returns The error.
 */
function missing(declared: string, feature: string): TypeError {
  return new TypeError(`@xaendar/router: the ${declared} of the routes need ${feature}() in provideRouter`);
}

/**
 * The key of the page (see `ServerPage`) on the document of a page `@xaendar/ssr` renders.
 *
 * N.B. A key of the global symbol registry, the one of `@xaendar/ssr`, read without depending on it: never change it.
 */
export const PAGE = /* @__PURE__ */ Symbol.for('xaendar.page');

/**
 * Tells whether the URL of a target takes something from the current one: its path, or its query.
 *
 * @param target - The target.
 * @param options - The query added and its handling.
 * @returns Whether it does.
 */
function readsCurrent(target: string, options: HrefOptions | undefined): boolean {
  const first = target.charCodeAt(0);
  return first === 63 /* ? */ || first === 35 /* # */ || first === 46 /* . */ || options?.queryHandling === 'merge' || options?.queryHandling === 'preserve';
}

/**
 * Makes a computed value, read by calling it.
 *
 * @param read - Computes the value.
 * @param equals - Whether two values are the same, `Object.is` by default.
 * @returns The getter of the value.
 */
function computed<Value>(read: () => Value, equals?: (a: Value, b: Value) => boolean): Getter<Value> {
  const value = new Signal.Computed(read, equals && { equals });
  return () => value.get();
}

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
 * The state before the router starts, and on the server for now: the root of the application, matching nothing. No
 * document has its URL, the port 0 serving nothing: no navigation before the first page is one to the page shown.
 */
export const INITIAL_STATE: RouterState = /* @__PURE__ */ Object.freeze({
  href: 'http://localhost:0/',
  path: '/',
  search: '',
  hash: '',
  data: undefined,
  match: NOTHING.match,
  preloads: NO_PRELOADS,
  reloads: 0,
  failure: undefined
});

/**
 * The style hiding the live region announcing the pages, read by screen readers only.
 */
export const VISUALLY_HIDDEN = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap';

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
    const { shadowRoot } = membersOf(element);
    const inner = shadowRoot && findById(shadowRoot, id);
    if (inner) {
      return inner;
    }
  }

  return null;
}

/**
 * Goes to the element of a fragment once the browser was asked to (`event.scroll()`), which moves the focus, `:target`
 * and where Tab goes on from there: by hand where it did not, for an element in a shadow root, where no browser looks,
 * and in Firefox, which goes to a single fragment per document in the navigations intercepted.
 *
 * @param target - The element.
 * @param left - The element holding the focus before the browser was asked.
 */
function goTo(target: Element, left: Element | null): void {
  const members = membersOf(target);
  members.scrollIntoView();
  // an element that cannot take the focus takes it away from the link followed, Tab going on from the element
  if (!members.matches(':target') || (left !== document.body && deepActiveElement() === left)) {
    focusOn(target);
  }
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
 * `provideRouter` gives and exposes the URL as signals read by calling them, as the signals of `@xaendar/reactivity` are.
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
   * The URL shown, from the root of the application: path, query and fragment (`/users/42?tab=posts#bio`), with one
   * `/` in front whatever the address bar shows: never another site for a link.
   */
  public readonly url: Getter<string>;
  /**
   * The path shown, from the root of the application (`/users/42`), in the spelling of the browser whatever the one of
   * the URL: `/@me` for `/%40me`.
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
   * The state after the last navigation.
   *
   * @internal
   */
  public readonly [SHOWN]: Getter<RouterState>;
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
   * Gives an outlet the injector of the route it shows: with `withRouteProviders()` only.
   *
   * @param outlet - The outlet.
   * @param view - The record of the route it shows, or the error page shown in its place; `undefined` for none.
   */
  public [PROVIDE]?(outlet: Node, view: RouteRecord | ErrorView | undefined): void;

  /**
   * Keeps the page an outlet leaves, and gives back the one kept for the route it shows now.
   *
   * @param outlet - The outlet, whose element is still the one it leaves.
   * @param left - The record of the route it leaves, `undefined` for none or an error page.
   * @param shown - The record of the route it shows, `undefined` for none or an error page.
   * @param forced - Whether the navigation creates the elements again.
   * @returns The element of the page kept, `undefined` to create one.
   */
  public [SWAP]?(outlet: KeepingOutlet, left: RouteRecord | undefined, shown: RouteRecord | undefined, forced: boolean): HTMLElement | undefined;

  /**
   * Destroys the pages kept.
   */
  public [DROP]?(): void;

  /**
   * Destroys the pages kept by the outlets that are out of the document for good.
   */
  public [SWEEP]?(): void;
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
   * The title of the page shown: the `title` of the innermost route matched declaring one or, for an error page, the
   * `errorTitle` of the route showing it, else the title given to `withErrorComponent()`; `undefined` for none. The
   * template of `withTitle()` makes the `document.title` of it.
   */
  public readonly title: Getter<string | undefined>;
  /**
   * The updates the outlets notified of a change ask for.
   *
   * @internal
   */
  public readonly [UPDATES] = new Set<() => void>();
  /**
   * The elements the outlets show, by the record of their route.
   */
  public readonly [ELEMENTS] = new Map<RouteRecord, HTMLElement>();

  /**
   * The records of the routes, created once (see {@link recordsOf}).
   *
   * @internal
   */
  protected readonly _records: readonly RouteRecord[] = recordsOf(inject(ROUTES));
  /**
   * Whether a route has a guard, redirects or preloads: the navigations of a table without any are never guarded.
   *
   * N.B. A table with one needs the feature running it, which {@link START} checks: a guard left out would let
   * everything in. `withBases()` sets it: every navigation is then guarded, the change of base being the last guard.
   *
   * @internal
   */
  protected _guarded = this._records.some(record => record.guarded);
  /**
   * What the features of `provideRouter` give the router.
   *
   * @internal
   */
  protected readonly _options = inject(ROUTER_OPTIONS);
  /**
   * Aborts the guarding running, if any.
   *
   * @internal
   */
  protected _pending: AbortController | undefined;
  /**
   * Whether the router is asking the browser for a document (`loadDocument`): the `navigate` event of that navigation is
   * left alone. For good in a document shown again that is loaded again (see `_restored` of `withGuards()`).
   *
   * @internal
   */
  protected _loading = false;
  /**
   * The key of the history entry of the page shown, `undefined` before the router starts: a signal, for `canGoBack()`.
   *
   * @internal
   */
  protected readonly _entry = new Signal.State<string | undefined>(undefined);
  /**
   * Where the page of each history entry was scrolled to as the reader left it, by the key of the entry (see `_show`).
   *
   * @internal
   */
  protected readonly _scrolled = new Map<string | undefined, ScrollToOptions>();
  /**
   * The key of the last entry `traverseTo` did not go back to (see `_revert`).
   *
   * @internal
   */
  protected _lost: string | undefined;
  /**
   * Whether `history.go` was asked for the page shown (see `_goBack`), its event still to come.
   *
   * @internal
   */
  protected _returning = false;
  /**
   * The navigations the Navigation API did not follow, `undefined` while it follows them.
   *
   * @internal
   */
  protected _untracked: Untracked | undefined;
  /**
   * Whether the last navigation is one the browser loads another document for: a move in the history would stop it.
   *
   * @internal
   */
  protected _leaving = false;
  /**
   * Whether that navigation ended one that made the current entry, whose page is never shown: what the browser loads may
   * be a file, the document staying, which nothing tells. Never for a reload, which loads that very page.
   *
   * @internal
   */
  protected _abandoned = false;
  /**
   * Tells the first URL, superseded, that a navigation is over (see `_waitForNext`).
   *
   * @internal
   */
  protected _over: (() => void) | undefined;
  /**
   * The fragment of the first URL, decoded, empty for none, until its element is found, or the one with `autofocus`
   * took the focus, or another navigation starts.
   *
   * @internal
   */
  protected _anchor: string | undefined;
  /**
   * The title the router wrote to the document last, `undefined` once a page without title took it back.
   *
   * @internal
   */
  protected _written: string | undefined;
  /**
   * The title the document had when the router showed its first page, shown again by a page without title.
   *
   * @internal
   */
  protected _untitled: string | undefined;
  /**
   * The document whose root started the router, the one of the window or of a page rendered on the server: the guards
   * inject from its root.
   *
   * @internal
   */
  protected _document: Node | undefined;
  /**
   * The page rendered on the server, whose response the router writes, `undefined` in the browser.
   *
   * @internal
   */
  protected _server: ServerPage | undefined;
  /**
   * The response of the page rendered on the server, which the guards and the preloads complete, `undefined` in the
   * browser.
   *
   * @internal
   */
  protected _response: PageResponse | undefined;
  /**
   * The state after the last navigation.
   *
   * @internal
   */
  protected readonly _state = new Signal.State<RouterState>(INITIAL_STATE);
  /**
   * Whether the URL shown is one of the application: not before the first page, whose URL has another origin, nor on a
   * page out of the base, for which `path()` is `/` too.
   *
   * @internal
   */
  protected readonly _isInside: Getter<boolean>;
  /**
   * The navigation in progress, a new object for each: ended only by its own end, never by the end of one it superseded.
   *
   * @internal
   */
  protected readonly _navigating = new Signal.State<PendingNavigation | null>(null);
  /**
   * The Navigation API of the document, once started.
   *
   * @internal
   */
  protected _navigation: Navigation | undefined;
  /**
   * The origin of the application, once started.
   *
   * @internal
   */
  protected _origin = 'http://localhost';
  /**
   * The path of the base of the application, ending with `/` (`/` for none).
   *
   * @internal
   */
  protected _base = '/';
  /**
   * Whether the router could not start, in a browser without the Navigation API: its state describes the URL of the
   * document, matching no route, and the outlets keep waiting, so that the page the server rendered stays.
   *
   * @internal
   */
  protected _unrouted = false;
  /**
   * Handles the `navigate` events of the document, untracked as the handlers it gives them: the browser calls both at
   * once, inside the effect that calls `history.replaceState` or follows a link, which would run again at each navigation.
   *
   * @internal
   */
  protected readonly _listener = (event: NavigateEvent): void => Signal.subtle.untrack(() => this._onNavigate(event));
  /**
   * Handles the document shown, again when the browser kept it as it was left (its back/forward cache).
   *
   * @internal
   */
  protected readonly _shownListener = ({ persisted }: PageTransitionEvent): void => {
    if (persisted) {
      this._restored();
    }
  };

  /**
   * Creates the router of a document: the root does, through `provideRouter`.
   */
  constructor() {
    const state = this[SHOWN] = () => this._state.get();
    const records = computed(() => state().match.records, sameList);
    this.url = computed(() => state().path + state().search + state().hash);
    this.path = computed(() => state().path);
    const search = computed(() => state().search);
    this.hash = computed(() => state().hash.slice(1));
    this.params = computed(() => state().match.params, sameRecord);
    this.query = computed(() => firstValues(search()), sameRecord);
    this.queryAll = computed(() => allValues(search()), sameListRecord);
    this.data = computed(() => state().data);
    this.matches = computed(() => records().map(record => record.route), sameList);
    this[VIEWS] = computed(() => {
      const { failure } = state();
      // the match ends with the route declaring the error page, which shows it in place of its element
      const above = failure ? failure.record ? records().slice(0, -1) : [] : records();
      const shown: (RouteRecord | ErrorView)[] = above.filter(record => record.renders);
      if (failure) {
        shown.push(failure);
      }

      return shown;
    }, sameList);
    this.error = computed(() => state().failure?.error);
    this[RELOADS] = computed(() => state().reloads);
    this[PENDING] = computed(() => state() === INITIAL_STATE || this._unrouted);
    this._isInside = computed(() => this._pathOf(new URL(state().href)) !== undefined);
    this.preloaded = computed(() => {
      const { preloads } = state();
      return Object.assign({}, ...records().map(record => preloads.get(record))) as Record<string, unknown>;
    }, sameRecord);
    this.navigating = computed(() => this._navigating.get(), samePending);
    this.title = computed(() => {
      const { failure, match } = state();
      const index = records().findLastIndex(({ route }) => route.title !== undefined);
      const given = failure ? failure.title : records()[index]?.route.title;
      if (typeof given !== 'function') {
        return given;
      }

      // an error page reads the parameters of the whole route failing, which may be below the one showing it
      const params = failure ? match.params : match.levels[index];
      // A function reading data may give null all the same: no title
      return given({ params, query: this.query(), preloaded: this.preloaded(), error: failure?.error }) ?? undefined;
    });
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
    this._checkTable();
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

    // The pages show all the same, created or preloaded again at each visit: told rather than refused
    if (DEV && !this[SWAP] && anyDeclares(this._records, ({ route }) => !!route.keepAlive)) {
      warnIgnored('keepAlive', 'withKeepAlive');
    }

    if (DEV && !this._reused && anyDeclares(this._records, ({ route }) => route.preloadKeep !== undefined)) {
      warnIgnored('preloadKeep', 'withPreloadCache');
    }

    this._document = owner;
    this._navigation = navigation;
    this._readBase();
    navigation.addEventListener('navigate', this._listener);
    addEventListener('pageshow', this._shownListener);
    // only the initial `about:blank` of a frame and a document no longer active have no current entry, nor an URL
    const entry = navigation.currentEntry!;
    this._entry.set(entry.key);
    const url = new URL(entry.url!);
    const data = entry.getState();
    const pending = this._begin(url, 'initial');
    const end = (): void => {
      this._end(pending);
      if (this._isAstray()) {
        // a navigation begun meanwhile, which showed nothing
        this._realign();
      }
    };
    // the browser looked for the element of the fragment, and for the one with `autofocus`, before the outlets showed
    // the page; a reload and a move in the history restore their scroll position instead
    const activation = navigation.activation?.navigationType;
    if (activation !== 'reload' && activation !== 'traverse') {
      this._anchor = decodeFragment(url.hash.slice(1));
    }

    // a page out of the base shows no route, as on the server: its links into the base are navigations as any
    if (this._pathOf(url) === undefined) {
      return this._commit(url, data, false, undefined, NOTHING).finally(end);
    }

    return this._first(navigation, url, data).finally(end);
  }


  /**
   * Scrolls to the element of the fragment of the first URL, once an outlet shows the page holding it: the browser
   * looked for it when the document loaded, before the application rendered anything, and never in the shadow roots
   * of a page the server rendered. A reader who scrolled meanwhile, or a page the browser scrolled, stays where it is.
   * Tab goes on from there, unless the page gave the focus to something. Without a fragment, the first element with
   * `autofocus` takes the focus the same way, unless something has it.
   */
  public [ANCHOR](): void {
    const id = this._anchor;
    if (id !== undefined) {
      // once the element shown rendered what it holds
      queueMicrotask(() => {
        if (this._anchor !== id) {
          return;
        }

        if (!id) {
          if (scrollY || deepActiveElement() !== document.body || autofocus(document)) {
            this._anchor = undefined;
          }

          return;
        }

        const target = findById(document, id);
        if (target) {
          this._anchor = undefined;
          if (!scrollY) {
            membersOf(target).scrollIntoView();
            // until the document is loaded the browser goes there itself, but in a shadow root
            if (deepActiveElement() === document.body && (document.readyState === 'complete' || membersOf(target).getRootNode() !== document)) {
              startFrom(target);
            }
          }
        }
      });
    }
  }

  /**
   * Checks that the router runs what its routes declare: a table with a `preload` needs `withPreloads()`, one with a
   * guard or a redirect `withGuards()` (which `withPreloads()` includes), one with `providers` `withRouteProviders()`.
   *
   * N.B. Always checked, in a build for production too: a guard left out lets everything in.
   *
   * @throws {TypeError} For a table without the feature it needs.
   * @internal
   */
  protected _checkTable(): void {
    if (!this._values && anyDeclares(this._records, record => record.preload.length > 0)) {
      throw missing('preloads', 'withPreloads');
    }

    if (this._guarded && !this._decide) {
      throw missing('guards and redirects', 'withGuards');
    }

    // a class scoped to a route by its providers would be the root's, shared by every route
    if (!this[PROVIDE] && anyDeclares(this._records, record => record.route.providers !== undefined)) {
      throw missing('providers', 'withRouteProviders');
    }
  }

  /**
   * Shows the first URL of the document: at once, the table of a router without `withGuards()` having no guard.
   *
   * @param navigation - The Navigation API of the document.
   * @param url - The first URL.
   * @param data - The data of its history entry.
   * @returns A promise fulfilled once shown.
   * @internal
   */
  protected _first(navigation: Navigation, url: URL, data: unknown): Promise<void> {
    return this._commit(url, data, false);
  }

  /**
   * Shows the URL of the request of a page on the server: only the router `provideRouter` makes there does.
   *
   * @param page - The page.
   * @param url - The URL of the request.
   * @returns Whether a guard refused the URL, `undefined` when the page answers a redirection, rendering no route.
   * @internal
   */
  protected _serve?(page: ServerPage, url: URL): Promise<boolean | undefined>;

  /**
   * Tells a navigation is in progress.
   *
   * @param url - Its destination.
   * @param navigationType - How it happens.
   * @returns The navigation in progress, which `_end` takes.
   * @internal
   */
  protected _begin(url: URL, navigationType: NavigationType | 'initial'): PendingNavigation {
    const pending: PendingNavigation = { url: url.href, path: this._pathOf(url) ?? '/', navigationType };
    if (navigationType !== 'initial') {
      // a navigation scrolls for itself
      this._anchor = undefined;
    }

    this._navigating.set(pending);
    return pending;
  }

  /**
   * Tells whether a navigation other than the first URL is in progress.
   *
   * @returns Whether one is.
   * @internal
   */
  protected _overtaken(): boolean {
    const pending = this._navigating.get();
    return pending !== null && pending.navigationType !== 'initial';
  }

  /**
   * Tells whether a navigation to another URL than the one shown is in progress, its page still to show.
   *
   * @returns Whether one is: never the first URL.
   * @internal
   */
  protected _goesElsewhere(): boolean {
    return this._overtaken() && this._navigating.get()!.url !== this._state.get().href;
  }

  /**
   * Waits for the navigations superseding the first URL to be over: it is never shown under their URL, and the
   * application starts on the page they show. The first URL is still shown when they show nothing (refused by a guard,
   * a lazy route that cannot load, left to the browser).
   *
   * @returns A promise fulfilled once none is in progress, or the router disposed.
   * @internal
   */
  protected async _waitForNext(): Promise<void> {
    while (this._overtaken()) {
      await new Promise<void>(resolve => {
        this._over = resolve;
      });
    }
  }

  /**
   * Tells a navigation is over, unless another one superseded it, to the first URL waiting for it too.
   *
   * @param pending - The navigation, as `_begin` gave it.
   * @internal
   */
  protected _end(pending: PendingNavigation): void {
    if (this._navigating.get() === pending) {
      this._navigating.set(null);
      this._over?.();
    }
  }

  /**
   * Navigates to a target: a path from the root of the application (`/users/42`, `users/42?tab=posts`), or a query
   * (`?tab=posts`) or a fragment (`#bio`) of the current path. While a navigation changing the query of the page shown is
   * in progress, a target or a query taking something from the current URL takes it from the URL of that navigation, which
   * ends `cancelled`: what it changed is kept. Until the first page is shown, the current URL is the one of the document.
   *
   * @param target - The target.
   * @param options - The query added and its handling, the data of the navigation, whether it replaces the current
   *   history entry and whether it happens even to the current URL.
   * @returns A promise fulfilled with how the navigation ended once it did (`error` for an error page shown,
   *   `same-url` at once for the URL shown, without a fragment to go to again, which stops a navigation in progress to
   *   another one), rejected with what a guard threw, the error of the loading of a route, or after too many redirects,
   *   when no `errorComponent` shows it.
   * @throws {TypeError} Before the router starts.
   */
  public navigate<const Target extends ProposedTarget>(target: RouteTarget<Target>, options: NavigateOptions = {}): Promise<NavigationOutcome> {
    // an effect navigating depends on what it reads itself, not on the URL nor on the navigation it starts
    return Signal.subtle.untrack(() => {
      const navigation = this._navigation;
      if (!navigation) {
        throw new TypeError('The router navigates once started, by provideRouter in provideRoot');
      }

      const url = this._resolve(target, options, new URL(readsCurrent(target, options) ? this._currentHref() : this._state.get().href));
      const keepScroll = options.scroll === 'preserve';
      if (!options.force && this._shows(url.href) && (keepScroll || !url.href.includes('#'))) {
        this._return();
        return Promise.resolve('same-url');
      }

      const ticket = new Ticket(!!options.force, options.viewTransition, keepScroll);
      const finished = finishedOf(navigation.navigate(url.href, {
        state: options.data,
        info: ticket,
        history: options.replace ? 'replace' : 'auto'
      }), navigation);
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
    });
  }

  /**
   * Tells whether an URL is the one of the page shown: a navigation to it has nothing to show.
   *
   * @param href - The URL.
   * @returns Whether it is: never for an URL its guards refused (the first one, or a path no `canMatch` guard let
   *   match), which they may let in the next time.
   * @internal
   */
  protected _shows(href: string): boolean {
    const shown = this._state.get();
    return shown.href === href && shown.match !== NOTHING.match;
  }

  /**
   * Gives the URL the targets of `navigate` start from: the one of the navigation in progress when it stays on the path
   * shown, so that a filter set while another one loads keeps it, else the one shown.
   *
   * @returns The URL.
   * @internal
   */
  protected _currentHref(): string {
    const pending = this._navigating.get();
    return pending?.path === this._state.get().path ? pending.url : this._shownHref();
  }

  /**
   * Gives the URL of the page shown. Before the first page the state has none yet: the URL of the page loading, which on
   * the server is the one of the request, or the one of the document when its page could not load.
   *
   * @returns The URL.
   * @internal
   */
  protected _shownHref(): string {
    const shown = this._state.get();
    return (shown === INITIAL_STATE && (this._navigating.get()?.url ?? this._navigation?.currentEntry?.url)) || shown.href;
  }

  /**
   * Stops the navigation in progress to another URL than the one shown, as a link to the page shown does: the browser
   * aborts it, lazy routes still loading included, for a navigation {@link _onNavigate} refuses.
   *
   * @internal
   */
  protected _return(): void {
    if (this._goesElsewhere()) {
      // keeping the scroll, refused with a fragment too
      finishedOf(this._navigation!.navigate(this._state.get().href, { info: new Ticket(false, undefined, true) })).catch(ignore);
    }
  }

  /**
   * Runs the preloads of the routes shown again, keeping their elements and calling no guard: after a mutation, the
   * page reads the new values in `preloaded()` with its form, focus and scroll as they are. `navigate` with `force`
   * creates the elements again instead. Nothing to load without `withPreloads()`.
   *
   * @returns A promise of `done` once the values are replaced, or of `cancelled` when a navigation began meanwhile,
   *   rejected with what a preload throws, the page and its values kept.
   *
   * @example
   * ```ts
   * await api.save(user);
   * await router.refresh();
   * ```
   */
  public refresh(): Promise<NavigationOutcome> {
    return Promise.resolve('done');
  }

  /**
   * Stops the navigation whose guards or preloads are running, as a navigation superseding it does: it ends
   * `cancelled`, the page shown staying. For a "Cancel" next to what `navigating()` shows.
   *
   * @returns Whether a navigation was stopped: `false` when none waits for a guard or a preload, for the first URL,
   *   and without `withGuards()`.
   */
  public cancel(): boolean {
    return false;
  }

  /**
   * Makes the `href` of a link to a target, as `navigate` makes its URL: the base of the application included, without
   * the origin.
   *
   * @param target - The target, as `navigate` takes it.
   * @param options - The query added and its handling.
   * @returns The path, query and fragment of the URL (`/app/users/42?tab=posts`).
   */
  public href<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: HrefOptions): string {
    // a path whose query owes nothing to the current one reads no signal: the binding of a link to it never runs again
    return relativeHref(this._resolve(target, options, readsCurrent(target, options) ? new URL(this._shownHref()) : undefined));
  }

  /**
   * Tells whether a target is the current path, or holds it with `exact: false` (the default): for the active class or
   * `aria-current` of a link, read in a binding, which runs again when the path changes. The query and the fragment of
   * the target are not compared. No target is active until the first page is shown, nor on a page out of the base.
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
  public isActive<const Target extends ProposedTarget>(target: ActiveTarget<Target>, options?: { readonly exact?: boolean }): boolean {
    if (!this._isInside()) {
      return false;
    }

    const current = this.path();
    const path = trimSlashes(current);
    // a target starting with a dot segment is resolved from the path shown, as `href` resolves it
    const targetPath = trimSlashes(encodePath(DOT_SEGMENT.test(target) ? new URL(target, `http://x${current}`).pathname : target.split(/[?#]/, 1)[0]));
    return path === targetPath || (!options?.exact && (targetPath === '' || path.startsWith(`${targetPath}/`)));
  }

  /**
   * Loads the classes of the lazy routes an URL matches, before a navigation asks for them: no guard is called, a
   * route with `canMatch` matches as if it had none and a route redirecting loads nothing. `withPreloads()` adds the
   * values the routes preload.
   *
   * @param target - The URL: a target as `navigate` takes it, or the URL itself (the one of a link).
   * @param _values - Whether the routes also preload their values, which only `withPreloads()` does.
   * @returns What is loading, nothing for an URL out of the application or left to the server (see `withServerPaths`),
   *   before the router starts and on a server.
   * @throws {TypeError} When the target is a string out of the application.
   * @internal
   */
  public [PREFETCH](target: string | URL, _values: boolean): Promise<unknown> | undefined {
    if (!this._navigation) {
      return undefined;
    }

    const path = this._pathOf(typeof target === 'string' ? new URL(this.href(target), this._origin) : target);
    if (path === undefined || this._leftToServer(path)) {
      return undefined;
    }

    const { records } = matchRoutes(this._records, path);
    // a redirect shows nothing: where it leads is not looked for
    return records.at(-1)?.redirectTo === undefined ? Promise.all(records.map(record => record.load())) : undefined;
  }

  /**
   * Stops following the navigations of the document: `disposeProviders(document)` calls it. A guarding running is
   * abandoned.
   */
  public [Symbol.dispose](): void {
    this._pending?.abort();
    this._pending = undefined;
    this._navigating.set(null);
    // the elements the outlets gave it go with it; the head stays as the last page left it
    this[ELEMENTS].clear();
    if (this._navigation) {
      this._navigation.removeEventListener('navigate', this._listener);
      removeEventListener('pageshow', this._shownListener);
      this._navigation = undefined;
    }

    this._over?.();
  }

  /**
   * Makes the absolute URL of a target.
   *
   * @param target - The target, as `navigate` takes it.
   * @param options - The query added and its handling.
   * @param current - The URL a query, a fragment or a path starting with a dot segment is relative to, and whose query the handling starts from; none for a
   *   path whose query owes nothing to it.
   * @returns The URL.
   * @throws {TypeError} For a target out of the application: an absolute URL, another origin (`//host`), a path climbing
   *   out of the base. A target an application takes from outside (a `returnTo` of the query) never leaves it.
   *
   * @internal
   */
  protected _resolve(target: string, options: HrefOptions | undefined, current: URL | undefined): URL {
    const first = target.charCodeAt(0);
    let url: URL;
    if (first === 63 /* ? */ || first === 35 /* # */) {
      url = new URL(target, current);
    } else {
      // a path from the root is made relative to the base: `./` so that its first segment is never read as a scheme
      // (`/users:42`), which a target without the slash still is (`https:…`, `javascript:…`); the backslashes an URL
      // reads as slashes go with them
      // `./` and `../` start from the path shown, as the `href` of a link written in its page does: `./edit` next to it
      // (the base shown without its last slash, `/app` for `/app/`, is the base: `./x` never leaves the application)
      const from = first === 46 /* . */ && current && DOT_SEGMENT.test(target) && this._pathOf(current) !== '/' ? current.origin + current.pathname : this._origin + this._base;
      url = new URL(first === 47 /* / */ ? `./${target.replace(/^[/\\]+/, '')}` : target, from);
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
   *
   * @internal
   */
  protected _readBase(): void {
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
   * @internal
   */
  protected _pathOf(url: URL): string | undefined {
    return url.origin === this._origin ? pathUnder(this._base, url.pathname) : undefined;
  }

  /**
   * Intercepts a navigation of the document into the application. It refuses the current URL unless the navigation is
   * forced or a move in the history, or goes to its fragment again (`#` too, the top of the page): a reader
   * who scrolled away follows the same link of an index. An entry a script makes for that URL is left as it is. With
   * guards, it shows the URL at once when they all let it go at once; else it prevents the navigation and issues it
   * again once they let it (a move in the history is guarded while the address bar shows it, then taken back when
   * refused).
   *
   * N.B. Deliberate: a reload is left to the browser, whoever asks for it. Who calls `location.reload()` wants a new
   * document, its modules and its memory included; `navigate` with `force` creates the page again without one, and
   * `refresh()` only loads its values.
   *
   * @param event - The event of the navigation.
   * @internal
   */
  protected _onNavigate(event: NavigateEvent): void {
    // WebKit tells a document it shows again of the move back to its entry
    if (!this._isAstray() && event.destination.key !== this._entry.get()) {
      this._scrolled.set(this._entry.get(), { left: scrollX, top: scrollY, behavior: 'instant' });
    }

    if (this._isReturn(event)) {
      // the page stays, with what was asked of the router since
      this._untracked?.moves.push([event.navigationType, event.destination.url]);
      event.intercept({ focusReset: 'manual', scroll: 'manual' });
      return;
    }

    if (this._isHistoryState(event)) {
      if (!this._pending) {
        // the browser aborted the navigation in progress; one its guards still hold goes on
        this._stay();
      }

      // only once the browser made the entry
      event.intercept({ focusReset: 'manual', scroll: 'manual', handler: () => Signal.subtle.untrack(async () => this._adopt(event)) });
      return;
    }

    if (event.downloadRequest !== null || !event.destination.url.startsWith('http')) {
      // a download and a link to another application (`mailto:`) leave the document where it is, and what its guards hold
      this._leaving = false;
      return;
    }

    const loading = this._loading;
    const { info, navigationType } = event;
    const url = new URL(event.destination.url);
    const isReload = navigationType === 'reload';
    const path = loading || isReload || !event.canIntercept || event.formData ? undefined : this._pathOf(url);
    const leaving = this._leaving = path === undefined || this._leftToServer(path);
    if (!leaving || this._navigating.get()?.navigationType !== 'initial') {
      // a navigation supersedes the guarding running, but the one of the first URL when another document is
      // asked for: a file downloaded leaves the application where it is, which nothing tells
      this._pending?.abort();
      this._pending = undefined;
    }

    if (isReload) {
      // the ones `navigation.reload({ state })` gives, which the browsers forget with the document
      this._keepData(event.destination.getState());
    }

    if (leaving) {
      if (!loading && this._overtaken()) {
        const ended = this._navigating.get()!;
        // the entry of a move in the history is the one of another page, to keep; the one a reload loads keeps its URL:
        // replaced meanwhile, Firefox loads the page shown under it
        this._abandoned = ended.navigationType !== 'traverse' && !isReload;
        // aborted by the browser, whatever its lazy routes still wait for
        this._end(ended);
      }

      return;
    }

    this._abandoned = false;

    if (this._resume(event, url)) {
      return;
    }

    const data = this._dataOf(event);
    const ticket = info instanceof Ticket ? info : undefined;
    const force = !!ticket?.force;
    // `url.hash` is empty for `#`
    if (!force && navigationType !== 'traverse' && this._shows(url.href) && (ticket?.keepScroll || !url.href.includes('#'))) {
      event.preventDefault();
      this._stay();
      return;
    }

    if (navigationType === 'push' && url.href === this._address()) {
      // a link to the URL the address bar shows (a fragment, a page refused, one still loading) replaces its entry:
      // WebKit, once it is intercepted, would add one. With an `info`, which tells it from the History API
      event.preventDefault();
      finishedOf(this._navigation!.navigate(url.href, { info: null, history: 'replace' })).catch(ignore);
      return;
    }

    const pending = this._begin(url, navigationType);
    this._take(event, url, data, force, ticket, pending, this._transition(event, ticket?.viewTransition));
  }


  /**
   * Tells whether a navigation is the one `_revert` asked for, taking the URL back to the one of the page shown: a move
   * back to a page left since is a navigation as any. The one of `history.go` carries no `info`.
   *
   * @param event - The event of the navigation.
   * @returns Whether it is.
   * @internal
   */
  protected _isReturn(event: NavigateEvent): boolean {
    const { destination, info, navigationType } = event;
    const asked = info === REVERT || (this._returning && navigationType === 'traverse');
    this._returning = false;
    return asked && (navigationType !== 'traverse' || (this._untracked ? destination.url === this._state.get().href : destination.key === this._entry.get()));
  }

  /**
   * Gives the data of the entry a navigation goes to.
   *
   * @param event - The event of the navigation.
   * @returns The data: for a move in the history, the ones of its entry, which WebKit leaves out of `event.destination`.
   *   None for a link or `location` going to a fragment, nor for the History API, whose entries have none: Firefox tells
   *   the ones of the entry left, WebKit `history.state`.
   * @internal
   */
  protected _dataOf({ destination, info, navigationType }: NavigateEvent): unknown {
    if (navigationType === 'traverse') {
      return destination.getState() ?? this._navigation!.entries().find(({ key }) => key === destination.key)?.getState();
    }

    return destination.sameDocument && info === undefined ? undefined : destination.getState();
  }

  /**
   * Writes data in the current entry, the ones it was made with too: Firefox forgets the ones given to `navigate` once
   * the document is loaded again, for every entry of the history.
   *
   * @param state - The data, by default the ones the entry holds: the entry of a navigation may be superseded already,
   *   its event may tell others (see `_dataOf`). Nothing is written when there are none, for which WebKit would throw.
   * @internal
   */
  protected _keepData(state: unknown = this._navigation?.currentEntry?.getState()): void {
    if (state !== undefined && !this._untracked) {
      this._navigation?.updateCurrentEntry({ state });
    }
  }

  /**
   * Tells whether a navigation is a `history.pushState` or a `history.replaceState` keeping the URL shown: a menu whose
   * entry makes back close it, a library saving a state of its own. A link to the same fragment is one of the same type
   * in the same document too: only its element tells it apart (`hashChange` is `false` for both, and WebKit says of what
   * a script does after a click that the user asked for it).
   *
   * @param event - The event of the navigation.
   * @returns Whether it is.
   * @internal
   */
  protected _isHistoryState({ destination, info, navigationType, sourceElement }: NavigateEvent): boolean {
    return destination.url === this._state.get().href
      && destination.sameDocument
      && (navigationType === 'push' || navigationType === 'replace')
      && info === undefined
      && !sourceElement;
  }

  /**
   * Takes the entry a script made for the URL shown (see `_isHistoryState`) as the one of the page, which stays with its
   * data: the entry gets them, for a reload and a move back to it, unless the script gave it others.
   *
   * @param event - The event of the navigation, whose entry is the current one.
   * @internal
   */
  protected _adopt(event: NavigateEvent): void {
    this._track(event, event.destination.url);
    if (event.signal.aborted) {
      // the current entry is already the one of the navigation superseding it
      return;
    }

    const entry = this._navigation!.currentEntry!;
    this._entry.set(entry.key);
    const shown = this._state.get();
    // the one of the entry: WebKit's `event.destination` gives the state of the History API
    const given = entry.getState();
    const data = given === undefined ? shown.data : given;
    this._keepData(data);
    if (data !== shown.data) {
      this._state.set({ ...shown, data });
    }
  }

  /**
   * Notes a navigation the Navigation API does not follow, and every one after it: it leaves the entry of a `push` or
   * of a `replace` out, and gives a move in the history no key.
   *
   * @param event - The event of the navigation, which the browser made.
   * @param href - Its destination.
   * @internal
   */
  protected _track({ navigationType, destination, signal }: NavigateEvent, href: string): void {
    const from = this._navigation?.currentEntry;
    if (from && (this._untracked || (!signal.aborted && (navigationType === 'traverse' ? !destination.key : from.url !== href)))) {
      (this._untracked ??= { from, moves: [] }).moves.push([navigationType, href]);
    }
  }

  /**
   * Ends the navigation in progress, which the browser or its guarding aborted: the page shown stays, with its URL.
   *
   * @internal
   */
  protected _stay(): void {
    const pending = this._navigating.get();
    if (pending) {
      this._end(pending);
    }

    this._realign();
  }

  /**
   * Takes the URL back to the one of the page shown when the address bar shows another: the browser changes it when a
   * navigation is intercepted, before its lazy routes load and, for a move in the history, before its guards answer. In
   * the next task, once the navigation showing nothing is over, unless another one began meanwhile. While the browser is
   * leaving the application, a move in the history would stop it: the entry the navigation made takes the URL instead,
   * the one of a move in the history being left as it is.
   *
   * @param pending - The navigation in progress that keeps the page shown, as `refresh()` does, `null` for none.
   * @internal
   */
  protected _realign(pending: PendingNavigation | null = null): void {
    void nextTask().then(() => {
      if ((this._navigating.get() ?? pending) !== pending || !this._isAstray()) {
        return;
      }

      if (!this._leaving) {
        void this._revert();
      } else if (this._abandoned) {
        const { href, data } = this._state.get();
        this._entry.set(this._navigation!.currentEntry!.key);
        this._replaceUrl(href, data);
      }
    });
  }

  /**
   * Replaces the URL of the current entry, its `navigate` event left alone: it stops no document loading, as `navigate`
   * would in WebKit.
   *
   * @param href - The URL.
   * @param state - The data of the entry, `undefined` for none.
   * @internal
   */
  protected _replaceUrl(href: string, state: unknown): void {
    const loading = this._loading;
    this._loading = true;
    history.replaceState(null, '', href);
    this._loading = loading;
    this._untracked?.moves.push(['replace', href]);
    this._keepData(state);
  }

  /**
   * Takes the document the browser shows again as it was left: a navigation in progress was aborted by the one leaving
   * the application, its URL maybe in the address bar already, which goes back to the one of the page shown.
   *
   * @internal
   */
  protected _restored(): void {
    this._leaving = false;
    this._stay();
  }

  /**
   * Gives the URL the address bar shows, which the Navigation API may not follow (see {@link Untracked}).
   *
   * @returns The URL, `undefined` once the router is disposed.
   * @internal
   */
  protected _address(): string | null | undefined {
    return this._untracked ? location.href : this._navigation?.currentEntry?.url;
  }

  /**
   * Tells whether the address bar shows another URL than the one of the page shown.
   *
   * @returns Whether it does: never before the first page, nor once the router is disposed.
   * @internal
   */
  protected _isAstray(): boolean {
    const entry = this._navigation?.currentEntry;
    const state = this._state.get();
    return !!entry && state !== INITIAL_STATE && (entry.key !== this._entry.get() || this._address() !== state.href);
  }

  /**
   * Takes the URL back to the one of the page shown: to its entry, else (replaced, or no longer in the history) by
   * replacing the current one.
   *
   * N.B. WebKit drops the move for another one asked at the same moment, and from then on refuses `traverseTo` to that
   * entry for good: the next time, `history.go` goes back to it.
   *
   * @returns A promise fulfilled once over, superseded included.
   * @internal
   */
  protected async _revert(): Promise<void> {
    const navigation = this._navigation!;
    const { index, key } = navigation.currentEntry!;
    const entry = this._entry.get();
    const shown = key === entry ? undefined : navigation.entries().find(one => one.key === entry);
    if (!shown) {
      const { href, data } = this._state.get();
      this._entry.set(key);
      await finishedOf(navigation.navigate(href, { state: data, history: 'replace', info: REVERT }), navigation).then(() => this._keepData(), ignore);
    } else if (entry === this._lost) {
      await this._goBack(shown.index - index);
    } else {
      await finishedOf(navigation.traverseTo(shown.key, { info: REVERT })).catch(() => {
        this._lost = entry;
      });
    }
  }

  /**
   * Takes the URL back to the one of the page shown with `history.go`.
   *
   * @param distance - How far its entry is from the current one.
   * @returns A promise fulfilled once over: with the navigation superseding it, if one does.
   * @internal
   */
  protected _goBack(distance: number): Promise<unknown> {
    this._returning = true;
    history.go(distance);
    return new Promise(resolve => this._navigation!.addEventListener('navigatesuccess', resolve, { once: true }));
  }

  /**
   * Takes a navigation `withGuards()` issued itself, as the one it guarded and issues again: none without it.
   *
   * @param _event - The event of the navigation.
   * @param _url - Its destination.
   * @returns Whether it took the navigation.
   * @internal
   */
  protected _resume(_event: NavigateEvent, _url: URL): boolean {
    return false;
  }

  /**
   * Takes a navigation the router follows: intercepted and shown at once, the table of a router without `withGuards()`
   * having no guard.
   *
   * @param event - The event of the navigation.
   * @param url - Its destination.
   * @param data - The data of its history entry.
   * @param force - Whether the elements of the routes are created again.
   * @param ticket - The ticket of the navigation, for the ones `navigate` asked for.
   * @param pending - The navigation in progress, which it ends.
   * @param types - The types of its view transition, `undefined` for none.
   * @internal
   */
  protected _take(event: NavigateEvent, url: URL, data: unknown, force: boolean, ticket: Ticket | undefined, pending: PendingNavigation, types: readonly string[] | undefined): void {
    this._intercept(event, url, () => this._commit(url, data, force, event.signal, undefined, types).finally(() => this._end(pending)), !!ticket?.keepScroll);
  }
  /**
   * Tells whether a navigation is animated with a view transition, and with which types: never without
   * `withViewTransitions()`.
   *
   * @param _event - The event of the navigation.
   * @param _asked - What `navigate` asked, `undefined` for what the feature says.
   * @returns The types of its view transition, `undefined` for none.
   * @internal
   */
  protected _transition(_event: NavigateEvent, _asked: boolean | undefined): readonly string[] | undefined {
    return undefined;
  }
  /**
   * Intercepts a navigation, scrolling once its page is shown, as `_show` does. The focus then goes to the first
   * element with `autofocus`, in the open shadow roots too, where only Chromium looks, scrolling to it as a document
   * loaded does unless the scroll was restored or kept; else back to the document, reset by the browser: unless the
   * page took it as it was shown, the element of a fragment has it,
   * or the page shown stays (its query, its data or its base changes), or no route is shown before nor after at the same
   * path: a field typed in, which the query holds, keeps it.
   *
   * @param event - The event of the navigation.
   * @param url - Its destination.
   * @param commit - Shows its page.
   * @param keepScroll - Whether it keeps the scroll position of the page (`scroll: 'preserve'`).
   * @internal
   */
  protected _intercept(event: NavigateEvent, url: URL, commit: () => Promise<void>, keepScroll = false): void {
    const stays = this._keepsPage(event, url);
    // the guards refusing the path are asked again: only once they answered it is known whether a page is shown
    const unshown = this._state.get().match === NOTHING.match && this._pathOf(url) === this._state.get().path;
    const keepsScroll = keepScroll || event.navigationType === 'traverse';
    const toFragment = !keepsScroll && url.hash.length > 1;
    event.intercept({
      scroll: 'manual',
      // the reset of the browser would take the focus back from the element of the fragment
      focusReset: stays || unshown || toFragment ? 'manual' : undefined,
      handler: () => Signal.subtle.untrack(async () => {
        const left = deepActiveElement();
        if (await this._show(event, url, commit, keepScroll) && !stays && !(unshown && this._state.get().match === NOTHING.match)) {
          const active = deepActiveElement();
          if ((!active || active === left || active === document.body) && !autofocus(document, keepsScroll) && (unshown || toFragment)) {
            focusOn(null);
          }
        }
      })
    });
  }

  /**
   * Tells whether a navigation keeps the page shown, with its elements: to its path, not forced.
   *
   * @param event - The event of the navigation.
   * @param url - Its destination.
   * @returns Whether it does: never for an error page, tried again, nor before the first page or after one refused.
   * @internal
   */
  protected _keepsPage({ info }: NavigateEvent, url: URL): boolean {
    const from = this._state.get();
    return from.match !== NOTHING.match
      && !from.failure
      && this._pathOf(url) === from.path
      && !((info instanceof Ticket || info instanceof Passed) && info.force);
  }

  /**
   * Shows the page of a navigation, then, unless it showed nothing new (superseded, taken back, redirected), scrolls
   * once the outlets updated and announces the page (with `withAnnouncer()`). A move in the history gets the scroll
   * the browser restores; a fragment, the element of its `id`, found in the open shadow roots too, which takes the focus (see
   * `goTo`); anything else, the top of the page (or the named anchor the browser finds); nothing with
   * `scroll: 'preserve'`. The page is announced when the path changed, or an error
   * page was shown or left: by its title when the routes give one or the page changed it, else by its path. When it
   * showed nothing, the URL goes back to the one of the page shown. What it throws (a lazy route that cannot load) is
   * reported when no promise of `navigate` nor of a navigation issued again tells it.
   *
   * N.B. In the handler: once the handlers of a navigation settle, `event.scroll()` throws. For a move in the history,
   * in the next task: WebKit makes its entry the current one only once the handlers ran, and until then the document is
   * on the entry left, whose scroll `event.scroll()` would restore.
   *
   * N.B. Deliberate: a move in the history goes where the router saw the reader leave the entry, instead of
   * calling `event.scroll()`, which restores something else: Chromium the scroll of the page left, once the layout of the
   * new one was read, Firefox no more than the page left could scroll, and Firefox and WebKit the top after a move back
   * refused once. It stays for an entry left by another document, which the router did not see.
   *
   * @param event - The event of the navigation.
   * @param url - Its destination.
   * @param commit - Shows its page.
   * @param keepScroll - Whether it keeps the scroll position of the page.
   * @returns A promise of whether the page shown is still to be given the focus: neither when the navigation showed
   *   nothing new, nor when the element of its fragment took it.
   * @internal
   */
  protected async _show(event: NavigateEvent, url: URL, commit: () => Promise<void>, keepScroll: boolean): Promise<boolean> {
    this._track(event, url.href);
    const isMove = event.navigationType === 'traverse';
    if (isMove) {
      await nextTask();
    } else {
      this._keepData();
    }

    const announce = this._announcement(this._state.get());
    const isShown = (): boolean => !event.signal.aborted && !this._isAstray();
    try {
      await commit();
    } catch (error) {
      if (!(event.info instanceof Ticket || event.info instanceof Passed)) {
        // a link, a move in the history: no promise tells it, and the browser reports nothing of a navigation intercepted
        reportError(error);
      }

      throw error;
    } finally {
      if (!isShown()) {
        // failed rather than superseded, only `refresh()` may have begun since, which shows no other URL
        this._realign(event.signal.aborted ? null : this._navigating.get());
      }
    }

    if (!isShown()) {
      return false;
    }

    // what the bindings of the page read of the router changes in a microtask queued when the state changed
    await Promise.resolve();
    // `scroll: 'preserve'` leaves the reader where they are: a switch of language, a tab or a filter in the query
    let target: Element | null = null;
    const entry = this._entry.get();
    const scrolled = this._scrolled.get(entry);
    this._scrolled.delete(entry);
    if (!keepScroll) {
      target = url.hash.length > 1 && !isMove ? findById(document, decodeFragment(url.hash.slice(1))) : null;
      const left = deepActiveElement();
      if (scrolled && isMove) {
        scrollTo(scrolled);
      } else {
        event.scroll();
        if (target) {
          goTo(target, left);
        }
      }
    }

    announce?.(this._state.get());
    return !target;
  }


  /**
   * Prepares the announcement of the page a navigation shows: none without `withAnnouncer()`.
   *
   * @param _from - The state the navigation leaves.
   * @returns Announces the page once shown, given its state; `undefined` for no announcement.
   * @internal
   */
  protected _announcement(_from: RouterState): ((state: RouterState) => void) | undefined {
    return undefined;
  }

  /**
   * Tells whether a path of the application is one the server answers, which the router leaves to the browser: none
   * without `withServerPaths()`.
   *
   * @param _path - The path, from the root of the application.
   * @returns Whether the browser loads it as a document.
   * @internal
   */
  protected _leftToServer(_path: string): boolean {
    return false;
  }

  /**
   * Calls a guard or a preload of a route: `withGuards()` and `withPreloads()` call each of them through it, so that
   * `withGuardTrace()` tells what it answers.
   *
   * @param _kind - Which one: a guard of the route, or `preload`.
   * @param _record - The record of the route.
   * @param _url - The URL guarded, from the root of the application.
   * @param call - Calls it.
   * @param _name - The key of a preload.
   * @returns What it answers.
   * @internal
   */
  protected _call<Value>(_kind: GuardTrace['kind'], _record: RouteRecord, _url: string, call: () => MaybeAsync<Value>, _name?: string): MaybeAsync<Value> {
    return call();
  }

  /**
   * Gives the guards and the preloads of a route what injects the values its `providers` give: with
   * `withRouteProviders()` only.
   *
   * @param record - The record whose providers, and its parents', are read: `undefined` for the root's only.
   * @returns What injects the values, `undefined` when no route gives any: the root's are.
   * @internal
   */
  protected _injectFor?(record: RouteRecord | undefined): GuardInject | undefined;

  /**
   * Forgets the values a route and the routes nested in it preloaded, prefetched or kept for a move in the history, read
   * from the values of the route now disposed of: defined by `withPreloads()`, extended by `withPreloadCache()`, called
   * by `withRouteProviders()`.
   *
   * @param record - The record of the route.
   * @internal
   */
  protected _forget?(record: RouteRecord): void;

  /**
   * Whether a page kept reads the values of a route: defined by `withKeepAlive()` only, called by
   * `withRouteProviders()`.
   *
   * @param record - The record of the route.
   * @returns Whether one does.
   * @internal
   */
  protected _holds?(record: RouteRecord): boolean;

  /**
   * Disposes of the values of the routes nothing reads any more: defined by `withRouteProviders()` only, called by
   * `withKeepAlive()`.
   *
   * @internal
   */
  protected _prune?(): void;

  /**
   * Calls the guards and the preloads of a navigation to an URL, following the redirects: defined by `withGuards()`
   * only, extended by `withBases()`.
   *
   * @param run - The guarding.
   * @param url - The URL.
   * @param data - The data of its entry.
   * @returns What the guards answer.
   * @internal
   */
  protected _decide?(run: Run, url: URL, data: unknown): MaybeAsync<Allowed | typeof BLOCKED>;

  /**
   * Makes what gives the guards and the preloads of a navigation their context: defined by `withGuards()` only, called
   * by `withPreloads()` too.
   *
   * @param run - The guarding.
   * @param url - The URL guarded.
   * @param path - Its path.
   * @param data - The data of its entry.
   * @returns Makes the context of a route.
   * @internal
   */
  protected _context?(run: Run, url: URL, path: string, data: unknown): ContextOf;

  /**
   * Tells the page of a request the `Cache-Control` it is about to be sent with, before the preloads of its routes run:
   * defined on the server only, called by `withPreloads()`.
   *
   * @param records - The routes the page shows, their guards passed.
   * @internal
   */
  protected _announceCache?(records: readonly RouteRecord[]): void;

  /**
   * Gives the values of the routes a navigation shows, once its guards let it: defined by `withPreloads()` only, called
   * by `withGuards()`.
   *
   * @param run - The guarding.
   * @param url - The URL shown.
   * @param data - The data of its entry.
   * @param match - The match.
   * @param first - The index of the first record entered, or kept with other parameters.
   * @param context - Makes the context of the preloads.
   * @returns The values, by record.
   * @internal
   */
  protected _values?(run: Run, url: URL, data: unknown, match: RouteMatch, first: number, context: ContextOf): MaybeAsync<Preloaded>;

  /**
   * Gives values a route preloaded before, reused instead of preloading them: with `withPreloadCache()` only.
   *
   * @param run - The guarding.
   * @param record - The record of the route.
   * @returns The values, `undefined` to preload them.
   * @internal
   */
  protected _reused?(run: Run, record: RouteRecord): Readonly<Record<string, unknown>> | undefined;

  /**
   * Loads the document again at the URL of a navigation whose lazy route failed to load: never without
   * `withChunkReload()`.
   *
   * @param _url - The destination of the navigation.
   * @returns Whether the document is loading it, the navigation showing nothing.
   * @internal
   */
  protected _reloadFor(_url: URL): boolean {
    return false;
  }

  /**
   * Finds the error page of a failure: the `errorComponent` of the route to blame or of the closest route holding it
   * that declares one, else the one of the options.
   *
   * @param blamed - What was thrown, with the route.
   * @param preloads - The values the routes preloaded, none by default: the ones of the routes above the error page,
   *   which stay in the page, are kept.
   * @returns The match, ending with the route declaring the error page (empty for the options'), and the error page.
   * @throws What was thrown, when no route nor the options give an `errorComponent`.
   * @internal
   */
  protected _failure(blamed: Blamed, preloads = NO_PRELOADS): Decided & { readonly failure: ErrorView } {
    let boundary = blamed.record;
    while (boundary && !boundary.route.errorComponent) {
      boundary = boundary.parent;
    }

    const component = boundary ? boundary.route.errorComponent : this._options.errorComponent;
    if (!component) {
      throw blamed.error;
    }

    const records: RouteRecord[] = [];
    const kept = new Map<RouteRecord, Readonly<Record<string, unknown>>>();
    for (let record = boundary; record; record = record.parent) {
      records.unshift(record);
      const values = record === boundary ? undefined : preloads.get(record);
      if (values) {
        kept.set(record, values);
      }
    }

    const { levels } = blamed;
    return { match: { records, levels, params: levels.at(-1) ?? {} }, preloads: kept, failure: new ErrorView(boundary, component, blamed.error, boundary?.route.errorTitle ?? this._options.errorTitle) };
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
   * @returns A promise fulfilled once shown (the error page of a route whose loading failed included), or cancelled: the
   *   first URL, once the navigations superseding it are over, shown when they show nothing.
   * @throws {Error} What a loading threw, when no route nor the options give an `errorComponent`.
   * @internal
   */
  protected async _commit(url: URL, data: unknown, force: boolean, signal?: AbortSignal, guarded?: Decided, transition?: readonly string[]): Promise<void> {
    const path = this._pathOf(url) ?? '/';
    let decided: Decided = guarded ?? { match: matchRoutes(this._records, path), preloads: NO_PRELOADS };
    const { match } = decided;
    // a table without guards: the one with guards tells it when it matches
    if (DEV && !guarded && !match.records.length && !this._server && this._pathOf(url) !== undefined) {
      warnUnmatched(path);
    }

    // the route declaring the error page shows it, not its element
    const loaded = shownIn(decided).records;
    const previous = this._state.get();
    const loadings = await Promise.allSettled(loaded.map(record => record.load()));
    if (!signal) {
      await this._waitForNext();
    }

    // the first URL has no signal: it is superseded once another navigation set the state, or the router is disposed
    if (signal ? signal.aborted : this._state.get() !== previous || (!this._server && !this._navigation)) {
      return;
    }

    const failed = loadings.findIndex(loading => loading.status === 'rejected');
    if (failed !== -1) {
      if (this._reloadFor(url)) {
        return;
      }

      decided = this._failure(new Blamed(loaded[failed], (loadings[failed] as PromiseRejectedResult).reason, match.levels), decided.preloads);
    }

    const show = (): void => {
      // a view transition calls it later: a navigation superseded meanwhile shows nothing
      if (!signal?.aborted) {
        if (signal) {
          // before what the page shown asks as it connects; the first URL keeps its own, whatever was navigated meanwhile
          this._entry.set(this._navigation?.currentEntry?.key);
        }

        this._apply(url, path, data, decided, force);
        this._updateOutlets();
      }
    };
    await this._reveal(show, previous === INITIAL_STATE ? undefined : transition);
  }


  /**
   * Makes the outlets show the state just set, before any effect reading the router runs: the page left is gone by then,
   * and never reads the parameters nor the values of the page shown. What an outlet throws (the constructor of a page)
   * is an uncaught error, the navigation and the other outlets going on.
   *
   * @internal
   */
  protected _updateOutlets(): void {
    const updates = this[UPDATES];
    for (const update of updates) {
      updates.delete(update);
      try {
        update();
      } catch (error) {
        // `reportError` without needing it: the DOM of a spec may have none
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }

  /**
   * Shows the page of a navigation: at once, a router without `withViewTransitions()` animating none.
   *
   * @param show - Shows the page.
   * @param _transition - The types of the view transition animating it, `undefined` for none.
   * @returns A promise when the page is shown later, by a view transition.
   * @internal
   */
  protected _reveal(show: () => void, _transition: readonly string[] | undefined): Promise<void> | void {
    show();
  }
  /**
   * Sets the state of a navigation shown, and writes its title to the document. The error an error page stands for is
   * written to the console, of the server too, but the one of `notFound()`, an answer as any.
   *
   * @param url - The URL.
   * @param path - Its path.
   * @param data - The data of its history entry.
   * @param decided - What it shows: the match, the values its routes preloaded, the error page.
   * @param force - Whether the elements of the routes are created again.
   * @internal
   */
  protected _apply(url: URL, path: string, data: unknown, { match, preloads, failure }: Decided, force: boolean): void {
    const { reloads } = this._state.get();
    this._state.set({
      href: url.href,
      path,
      search: url.search,
      hash: url.hash,
      data,
      match,
      preloads,
      reloads: force ? reloads + 1 : reloads,
      failure
    });
    if (failure && !isNotFound(failure.error)) {
      // no longer anywhere else: neither the promise of the navigation nor the browser tells it
      console.error(failure.error);
    }

    const title = this.title();
    const text = title !== undefined && this._options.title ? this._options.title(title) : title;
    if (SERVER && this._server) {
      // on the server, the title of the response, written into the template
      if (text !== undefined) {
        this._server.title = text;
      }
    } else if (!this._server) {
      // the title the document has when the router shows its first page, before any element of a page sets one: the
      // template's, unless the server wrote this very title into it, which leaves none known
      this._untitled ??= document.title === text ? '' : document.title;
      if (text !== undefined) {
        this._written = document.title = text;
      } else if (this._written !== undefined && document.title === this._written) {
        // a page without title: never the title of the page left, unless the page set its own
        document.title = this._untitled;
        this._written = undefined;
      }
    }

    this._writeHead(path, title);
  }


  /**
   * Writes the head of the page shown: nothing without `withHead()`.
   *
   * @param _path - The path shown.
   * @param _title - The title its routes give, `undefined` for none.
   * @internal
   */
  protected _writeHead(_path: string, _title: string | undefined): void {}
}
