import { ABORTED, attempt, blame, Blamed, BLOCKED, ELEMENTS, finishedOf, INITIAL_STATE, ignore, isCancellation, MAX_REDIRECTS, NO_PRELOADS, NOTHING, Passed, PREFETCH, REVERT, type Allowed, type Preloaded, type Router, type RouterState, type Run, type Ticket } from '../../models/router/router.model';
import type { RouteRecord } from '../../models/route-record/route-record.model';
import type { GuardContext, GuardResult, MaybeAsync, RedirectCommand } from '../../types/guard.type';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { PendingNavigation } from '../../types/pending-navigation.type';
import type { Route } from '../../types/route.type';
import type { RouteMatch } from '../../types/route-match.type';
import type { RouterFeature } from '../../types/router-feature.type';
import type { ServerPage } from '../../types/server-page.type';
import { HYDRATION, SERVER } from '../../utils/build-flags/build-flags.utils';
import { DEV, warnUnmatched } from '../../utils/dev/dev.utils';
import { sameList, sameRecord } from '../../utils/equality/equality.utils';
import { andThen, isThenable, rescue } from '../../utils/maybe-async/maybe-async.utils';
import { matchGuarded, NO_MATCH, Redirection } from '../../utils/match/match.utils';
import { firstValues } from '../../utils/query/query.utils';
import { relativeHref } from '../../utils/relative-href/relative-href.utils';
import { decidedByServer, toTransfer, TRANSFER_KEY } from '../../utils/server-transfer/server-transfer.utils';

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
 * Lists the routes leading to a record, from the root of the table to its own.
 *
 * @param record - The record.
 * @returns The routes, the outermost first.
 */
function routesTo(record: RouteRecord): readonly Route[] {
  const routes: Route[] = [];
  for (let current: RouteRecord | undefined = record; current; current = current.parent) {
    routes.unshift(current.route);
  }

  return routes;
}

/**
 * Counts the routes a match shares with the page shown, from the root: the ones whose elements stay.
 *
 * @param match - The match.
 * @param from - The page shown.
 * @returns How many, none when an error page is shown.
 */
function sharedRecords(match: RouteMatch, from: RouterState): number {
  const { records } = match;
  const previous = from.match.records;
  let shared = 0;
  if (!from.failure) {
    while (shared < records.length && shared < previous.length && records[shared] === previous[shared]) {
      shared++;
    }
  }

  return shared;
}

/**
 * Counts the routes a match shares with the page shown whose parameters are the same, from the root: the ones of their
 * segments and of their parents', the rest a `**` matches included.
 *
 * @param match - The match.
 * @param from - The page shown.
 * @param shared - How many routes they share (see {@link sharedRecords}).
 * @returns How many.
 */
function keptRecords(match: RouteMatch, from: RouterState, shared: number): number {
  const { records, params } = match;
  const previous = from.match.params;
  for (let i = 0; i < shared; i++) {
    for (const segment of records[i].segments) {
      const name = segment.charCodeAt(0) === 58 /* : */ ? segment.slice(1) : segment;
      if ((name !== segment || segment === '**') && params[name] !== previous[name]) {
        return i;
      }
    }
  }

  return shared;
}

/**
 * Extends the router with the guards, the redirects and the preloads of its routes.
 *
 * @param Base - The class of the router.
 * @returns The class running them.
 */
function guarded(Base: typeof Router): typeof Router {
  return class GuardedRouter extends Base {
    protected override readonly _guards = true;
    /**
     * The values `prefetch()` made the routes of an URL preload, by path and query: a navigation there takes them
     * instead of calling the preloads again (see {@link Prefetched}).
     */
    protected readonly _prefetched = new Map<string, Prefetched>();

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
      // what was preloaded too long ago is never taken (`_apply` drops what was preloaded from another page)
      for (const [other, { time }] of prefetched) {
        if (performance.now() - time > PREFETCH_LIFE) {
          prefetched.delete(other);
        }
      }

      let entry = prefetched.get(key);
      if (!entry) {
        const run = this._run('push', false, new AbortController().signal);
        const context = this._context(run, url, path, undefined);
        const match = matchGuarded(this._records, path) as RouteMatch;
        const first = keptRecords(match, from, sharedRecords(match, from));
        let values: MaybeAsync<Preloaded>;
        try {
          values = this._preload(run, match, first, url.search, record => context(record, match.params, match.records));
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
     * Drops what `prefetch()` preloaded from the page left: which routes preload again depends on the page shown.
     */
    protected override _apply(...shown: Parameters<Router['_apply']>): void {
      this._prefetched.clear();
      super._apply(...shown);
    }

    public override [Symbol.dispose](): void {
      this._prefetched.clear();
      super[Symbol.dispose]();
    }

    /**
     * Shows the first URL of the document once guarded as any navigation, or as the server decided it (see
     * `decidedByServer`): refused it shows no route, redirected it replaces its entry.
     *
     * @param navigation - The Navigation API of the document.
     * @param url - The first URL.
     * @param data - The data of its history entry.
     * @returns A promise fulfilled once shown, rejected with what a guard throws without error page.
     */
    protected override _first(navigation: Navigation, url: URL, data: unknown): Promise<void> {
      if (!this._guarded) {
        return super._first(navigation, url, data);
      }

      const transferred = HYDRATION && data === undefined ? decidedByServer(this._records, this._base, this._pathOf(url)!, url.search) : undefined;
      if (transferred) {
        return this._commit(url, data, false, undefined, transferred);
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

          if (result.external) {
            // the document is leaving: nothing is shown meanwhile
            this._load(result.url.href, true);
            return undefined;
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
      );
    }

    /**
     * Shows the URL of the request of a page on the server once guarded as the first one of a browser, and transfers
     * what it decided to the browser. A redirection renders no route: the page answers it.
     *
     * @param page - The page.
     * @param url - The URL of the request.
     * @returns Whether a guard refused the URL, `undefined` when the page answers a redirection.
     */
    protected override async _serve(page: ServerPage, url: URL): Promise<boolean | undefined> {
      // nothing of it in the bundle of the browser
      if (!SERVER || !this._guarded) {
        return super._serve(page, url);
      }

      const run = this._run('initial', false, page.signal ?? new AbortController().signal);
      const result = await attempt(() => this._decide(run, url, undefined));
      if (result !== BLOCKED && result.redirected) {
        page.status ??= run.status ?? 302;
        // a redirect out of the application, which only a guard asks for, keeps its origin
        page.location ??= result.external ? result.url.href : relativeHref(result.url);
        return undefined;
      }

      const blocked = result === BLOCKED;
      await this._commit(url, undefined, false, undefined, blocked ? NOTHING : result as Allowed);
      const { match, preloads, failure } = this._state.get();
      // what the browser reuses at its first navigation: never an error page, whose error JSON does not hold
      const transfer = blocked || failure ? undefined : toTransfer(this._records, this._base, this._pathOf(url)!, url.search, match.records, preloads);
      if (transfer) {
        page.state[TRANSFER_KEY] = transfer;
      }

      return blocked;
    }

    /**
     * Takes a navigation the router issued itself: the one taking back a move in the history a guard refused, left as
     * it is, and the one it guarded and issues again, shown at once with what its guards decided.
     *
     * @param event - The event of the navigation.
     * @param url - Its destination.
     * @returns Whether it took the navigation.
     */
    protected override _resume(event: NavigateEvent, url: URL): boolean {
      const { info, signal } = event;
      if (info === REVERT) {
        event.intercept({ focusReset: 'manual', scroll: 'manual' });
        return true;
      }

      const data = event.destination.getState();
      if (info instanceof Passed && info.href === url.href) {
        // the navigation guarded, issued again: still the one in progress
        const passed = this._begin(url, this._navigating.get()!.navigationType);
        const types = this._transition(event, info.viewTransition);
        this._intercept(event, url, () => this._commit(url, data, info.force, signal, info, types).finally(() => this._end(passed)), info.keepScroll);
        return true;
      }

      return false;
    }

    /**
     * Takes a navigation the router follows: allowed at once without redirect, it is intercepted and shown; else it is
     * prevented until its guards answer (see `_settle`), or guarded in place when it cannot be (see `_guardInPlace`).
     *
     * @param event - The event of the navigation.
     * @param url - Its destination.
     * @param data - The data of its history entry.
     * @param force - Whether the elements of the routes are created again.
     * @param ticket - The ticket of the navigation, for the ones `navigate` asked for.
     * @param pending - The navigation in progress, which it ends.
     * @param types - The types of its view transition, `undefined` for none.
     */
    protected override _take(event: NavigateEvent, url: URL, data: unknown, force: boolean, ticket: Ticket | undefined, pending: PendingNavigation, types: readonly string[] | undefined): void {
      if (!this._guarded) {
        super._take(event, url, data, force, ticket, pending, types);
        return;
      }

      const { navigationType, signal } = event;
      const end = (): void => this._end(pending);
      const controller = this._pending = new AbortController();
      // a move in the history may reuse the values its entry showed
      const run = this._run(navigationType, force, controller.signal, navigationType === 'traverse' ? event.destination.id : undefined);
      const guarded = attempt(() => this._decide(run, url, data));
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
    protected _settle(guarded: MaybeAsync<Allowed | typeof BLOCKED>, ticket: Ticket | undefined, controller: AbortController, type: NavigationType, key: string, pending: PendingNavigation): void {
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

          if (result.external) {
            // out of the application, were the URL a path of its base: the document loads it, the router never routes it
            this._load(result.url.href, result.replace);
            ticket?.settle('redirected');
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
    protected _traverseAgain(key: string, info: Passed, pending: PendingNavigation): Promise<NavigationHistoryEntry> {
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
    protected async _guardInPlace(guarded: MaybeAsync<Allowed | typeof BLOCKED>, url: URL, data: unknown, force: boolean, signal: AbortSignal, controller: AbortController, transition: readonly string[] | undefined): Promise<void> {
      this._inPlace = controller;
      try {
        const result = await guarded;
        if (controller.signal.aborted) {
          return;
        }

        this._pending = undefined;
        if (result === BLOCKED) {
          this._revert();
        } else if (result.external) {
          this._load(result.url.href, true);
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
    protected _revert(): void {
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
     * @param entry - The `id` of the history entry a move in the history goes to.
     * @returns The guarding.
     */
    protected _run(type: NavigationType | 'initial', force: boolean, signal: AbortSignal, entry?: string): Run {
      return {
        type,
        force,
        signal,
        from: this._state.get(),
        deactivated: new Set(),
        hops: [],
        entry,
        replace: type === 'replace' || type === 'reload' || type === 'initial'
      };
    }


    /**
     * Calls the guards of a navigation to an URL: the `canMatch` ones of the routes its path reaches, the `canDeactivate`
     * ones of the routes it leaves (the innermost first), then the `canActivate` ones of the routes it enters, or keeps
     * with other parameters, and of the ones below (the outermost first), following the redirects. None for a change of the query or the fragment alone, which runs only the preloads of the
     * routes whose `preloadOn` names what changed.
     *
     * @param run - The guarding.
     * @param url - The URL.
     * @param data - The data of its entry.
     * @returns What the guards answer, the error page of the route failing included: at once while they all answer at
     *   once, else a promise.
     * @throws What a `canDeactivate` guard throws, and what a route throws when none of its routes nor the options give
     *   an `errorComponent`.
     */
    protected override _decide(run: Run, url: URL, data: unknown): MaybeAsync<Allowed | typeof BLOCKED> {
      return rescue(() => this._guard(run, url, data), (error): Allowed => {
        if (!(error instanceof Blamed)) {
          throw error;
        }

        const { match, failure } = this._failure(error);
        // a redirect failing (a target out of the application, a loop) leaves the URL asked for, where the error page
        // is shown: no redirect to itself, which a server would answer in a loop
        const redirected = run.hops.length > 0 && this._pathOf(url)! + url.search !== run.hops[0];
        return { url, data, match, preloads: NO_PRELOADS, failure, force: run.force, redirected, replace: run.replace };
      });
    }


    /**
     * Makes what gives every guard and preload of a navigation its context: what they get alike is made once, at the
     * first one called.
     *
     * @param run - The guarding.
     * @param url - The URL guarded.
     * @param path - Its path.
     * @param data - The data of its entry.
     * @returns Makes the context of a route, given the parameters matched.
     */
    protected _context(run: Run, url: URL, path: string, data: unknown): (record: RouteRecord, params: Readonly<Record<string, string>>, matched?: readonly RouteRecord[]) => GuardContext {
      const { from } = run;
      let target: string | undefined;
      let query: Readonly<Record<string, string>>;
      let left: GuardContext['from'];
      let routes: readonly Route[] | undefined;
      let routed: readonly RouteRecord[] | RouteRecord | undefined;
      return (record, params, matched) => ({
        url: target ??= path + url.search + url.hash,
        path,
        params,
        query: query ??= firstValues(url.search),
        data,
        from: left ??= { url: from.path + from.search + from.hash, path: from.path, params: from.match.params },
        navigationType: run.type,
        route: record.route,
        // read by few guards: made when asked for, once for the guards of a match
        get matches(): readonly Route[] {
          if (routed !== (matched ?? record)) {
            routed = matched ?? record;
            routes = matched ? matched.map(one => one.route) : routesTo(record);
          }

          return routes!;
        },
        // a `canMatch` guard, called before its route matches, reads the values of the routes above it only
        inject: this._injectFor(matched ? record : record.parent),
        signal: run.signal,
        request: this._server?.request,
        response: this._response
      });
    }


    /**
     * Runs the preloads of the routes shown again, as a reload does, keeping their elements: no guard is called, and the
     * values replace the ones of `preloaded()` once they are all loaded. What `prefetch()` preloaded is dropped, older than
     * what it loads, even when it shows no page (an error page, before the first navigation).
     *
     * @returns A promise of `done`, or of `cancelled` when a navigation began meanwhile, rejected with what a preload
     *   throws, the page and its values kept.
     */
    public override refresh(): Promise<NavigationOutcome> {
      this._prefetched.clear();
      const from = this._state.get();
      if (from === INITIAL_STATE || from.failure || !this._navigation) {
        return super.refresh();
      }

      this._pending?.abort();
      const controller = this._pending = new AbortController();
      const url = new URL(from.href);
      const pending = this._begin(url, 'reload');
      const run = this._run('reload', true, controller.signal);
      const context = this._context(run, url, from.path, from.data);
      const loaded = attempt(() => this._preload(run, from.match, 0, from.search, record => context(record, from.match.params, from.match.records)));
      return new Promise<NavigationOutcome>((resolve, reject) => {
        // a navigation, another refresh or `cancel` ends it at once, whatever its preloads still wait for
        controller.signal.addEventListener('abort', () => resolve('cancelled'), { once: true });
        Promise.resolve(loaded).then(
          preloads => {
            // never once aborted, by a navigation setting the state first: `_preload` then throws
            this._apply(url, from.path, from.data, from.match, undefined, false, { match: from.match, preloads });
            resolve('done');
          },
          (error: unknown) => reject(error instanceof Blamed ? error.error : error)
        );
      }).finally(() => {
        this._end(pending);
        if (this._pending === controller) {
          this._pending = undefined;
        }
      });
    }


    /**
     * Stops the navigation whose guards or preloads are running: it ends `cancelled`, and a move in the history the
     * browser already made is taken back.
     *
     * @returns Whether one was running: never the first URL, which the application starts on.
     */
    public override cancel(): boolean {
      const pending = this._pending;
      if (!pending || this._navigating.get()?.navigationType === 'initial') {
        return false;
      }

      const inPlace = this._inPlace === pending;
      pending.abort();
      this._pending = undefined;
      if (inPlace) {
        this._revert();
      }

      return true;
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
    protected _guard(run: Run, url: URL, data: unknown): MaybeAsync<Allowed | typeof BLOCKED> {
      const path = this._pathOf(url)!;
      const { from } = run;
      // nothing is shown before the first navigation, whatever the path of the initial state, nor for a first URL out of
      // the base, whose path `/` is no path of the application; an error page shown is tried again, whatever changed
      const same = !run.force && from !== INITIAL_STATE && !from.failure && path === from.path && this._pathOf(new URL(from.href)) !== undefined;
      // but the preloads of the routes shown that depend on what changed of the query, which run again, alone
      if (same && !from.match.records.some(record => queryChanged(record, from.search, url.search))) {
        return { url, data, match: from.match, preloads: from.preloads, force: false, redirected: run.hops.length > 0, replace: run.replace };
      }

      const context = this._context(run, url, path, data);
      const shown = path + url.search + url.hash;
      // the same path is the same match: no route is tried again
      const matched = same ? from.match : matchGuarded(this._records, path, (record, params) => blame(record, params, () => this._sequence(record.canMatch.map(guard => () => this._call('canMatch', record, shown, () => guard(context(record, params)))), run.signal)));
      return andThen(matched, match => {
        if (match instanceof Redirection) {
          return this._redirect(run, url, data, match.target, match.static, match.status);
        }

        if (DEV && match === NO_MATCH && !this._server) {
          warnUnmatched(path);
        }

        const { records, params } = match;
        const previous = from.match.records;
        const first = run.force ? 0 : sharedRecords(match, from);
        // a guard answered for the parameters it was given: a route kept with others is entered again
        const kept = keptRecords(match, from, first);

        const checks: (() => MaybeAsync<GuardResult>)[] = [];
        for (let i = previous.length - 1; i >= first; i--) {
          const record = previous[i];
          if (record.canDeactivate.length && !run.deactivated.has(record)) {
            for (const guard of record.canDeactivate) {
              // a guard redirecting lets the route go: the redirect leaves it too
              checks.push(() => andThen(this._call('canDeactivate', record, shown, () => guard(this[ELEMENTS].get(record), context(record, params, records))), answer => {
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

        for (let i = kept; i < records.length; i++) {
          const record = records[i];
          for (const guard of record.canActivate) {
            checks.push(() => blame(record, params, () => this._call('canActivate', record, shown, () => guard(context(record, params, records)))));
          }
        }

        return andThen(this._sequence(checks, run.signal), answer => {
          if (answer === true) {
            const preload = (): MaybeAsync<Preloaded> => this._preload(run, match, kept, url.search, (record: RouteRecord) => context(record, params, records));
            // what `prefetch()` preloaded for this URL from this page, unless the navigation carries what the preloads
            // would read (its data) or asks for them again (`force`, a reload)
            const key = path + url.search;
            const ready = this._prefetched.get(key);
            let loaded: MaybeAsync<Preloaded>;
            if (ready && !run.force && data === undefined && performance.now() - ready.time <= PREFETCH_LIFE && sameList(ready.match.records, records) && sameRecord(ready.match.params, params)) {
              this._prefetched.delete(key);
              loaded = ready.values.then(
                values => {
                  if (run.signal.aborted) {
                    throw ABORTED;
                  }

                  return values;
                },
                () => {
                  if (run.signal.aborted) {
                    throw ABORTED;
                  }

                  return preload();
                }
              );
            } else {
              loaded = preload();
            }

            return andThen(loaded, (preloads): Allowed => (
              { url, data, match, preloads, force: run.force, redirected: run.hops.length > 0, replace: run.replace }
            ));
          }

          return answer === false ? BLOCKED : this._redirect(run, url, data, answer, false);
        });
      });
    }


    /**
     * Loads the values the routes of a match preload, all at once: the routes entered, and the routes kept whose
     * parameters (of their segments and of their parents') changed or whose `preloadOn` names what changed of the query, or
     * all with `force` and reloads; the other routes keep
     * the values they preloaded.
     *
     * @param run - The guarding.
     * @param match - The match.
     * @param first - The index of the first record entered, or kept with other parameters.
     * @param search - The query of the destination.
     * @param context - Makes the context of the preloads of a record.
     * @returns The values preloaded by record: at once when none runs or all answer at once, else a promise.
     */
    protected _preload(run: Run, match: RouteMatch, first: number, search: string, context: (record: RouteRecord) => GuardContext): MaybeAsync<Preloaded> {
      const { from } = run;
      const preloads = new Map<RouteRecord, Readonly<Record<string, unknown>>>();
      const pending: Promise<unknown>[] = [];
      // what each route preloading gives the ones below it: its values, and what they still wait for
      const above: { readonly values: Readonly<Record<string, unknown>>, readonly waited: Promise<unknown>[] }[] = [];
      // a route preloading again makes the ones below it preload again: their values may derive from its own
      let fresh = false;
      try {
        match.records.forEach((record, index) => {
          if (!record.preload.length) {
            return;
          }

          const previous = from.preloads.get(record);
          if (previous && index < first && !queryChanged(record, from.search, search)) {
            preloads.set(record, previous);
            above.push({ values: previous, waited: [] });
            return;
          }

          const reused = fresh ? undefined : this._reused(run, record);
          if (reused) {
            preloads.set(record, reused);
            above.push({ values: reused, waited: [] });
            return;
          }

          fresh = true;

          const values: Record<string, unknown> = {};
          const waited: Promise<unknown>[] = [];
          const given = context(record);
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

          above.push({ values, waited });
          for (const [key, preload] of record.preload) {
            const value = blame(record, match.params, () => this._call('preload', record, given.url, () => preload(given, parent), key));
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
    protected _sequence(checks: readonly (() => MaybeAsync<GuardResult>)[], signal: AbortSignal, from = 0): MaybeAsync<GuardResult> {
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
     * @param status - The status of the response redirecting, the one of a `redirectTo` route.
     * @returns What the guards of the target answer, or the redirect out of the application a guard asked for.
     * @throws {Error} After too many redirects.
     */
    protected _redirect(run: Run, url: URL, data: unknown, target: string | RedirectCommand, isStatic: boolean, status?: number): MaybeAsync<Allowed | typeof BLOCKED> {
      const { hops } = run;
      hops.push(this._pathOf(url)! + url.search);
      // redirects of different statuses answer the default one: only what every hop says of the page holds for the last
      status ??= typeof target === 'string' ? undefined : target.status;
      run.status = hops.length === 1 || run.status === status ? status : undefined;
      if (typeof target !== 'string' && target.url !== undefined) {
        return this._leave(run, target.url);
      }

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
     * Makes the answer of a guard redirecting out of the application: a navigation redirected to that URL, showing no
     * route, which the browser loads and the server answers.
     *
     * @param run - The guarding.
     * @param target - The URL the guard gave.
     * @returns The answer.
     * @throws {TypeError} For an URL that is not an absolute `http:` or `https:` one, as the error of the routes.
     */
    protected _leave(run: Run, target: string): Allowed {
      const url = URL.parse(target);
      if (!url || !/^https?:$/.test(url.protocol)) {
        throw new Blamed(undefined, new TypeError(`@xaendar/router: a guard redirects out of the application to an absolute http: or https: URL, not ${JSON.stringify(target)}`), {});
      }

      return { url, data: undefined, match: NO_MATCH, preloads: NO_PRELOADS, force: false, redirected: true, replace: run.replace, external: true };
    }

  };
}

/**
 * The feature of {@link withGuards}, one for every router.
 */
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
  const on = record.preloadOn;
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

const GUARDS: RouterFeature = { order: 0, extend: guarded };

/**
 * Makes the router run the guards (`canMatch`, `canActivate`, `canDeactivate`), the redirects (`redirectTo`) and the
 * preloads (`preload`) of its routes. A table declaring one without it is refused when the router starts, with a
 * `TypeError`: a guard left out would let everything in. An application whose routes declare none leaves it out, and
 * bundles none of it.
 *
 * @returns The feature, for `provideRouter`.
 * @example
 * await provideRoot(provideRouter(routes, withGuards()));
 */
export function withGuards(): RouterFeature {
  return GUARDS;
}
