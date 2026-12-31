import { inject, type InjectOptions, type Token } from '@xaendar/di';
import type { RouteRecord } from '../../models/route-record/route-record.model';
import { ABORTED, attempt, blame, Blamed, BLOCKED, ELEMENTS, finishedOf, ignore, INITIAL_STATE, isCancellation, MAX_REDIRECTS, NO_PRELOADS, NOTHING, Passed, shownIn, START, type Allowed, type ContextOf, type Decided, type Router, type RouterState, type Run, type Ticket } from '../../models/router/router.model';
import type { GuardInject, GuardResult, MaybeAsync, RedirectCommand } from '../../types/guard.type';
import type { PendingNavigation } from '../../types/pending-navigation.type';
import type { RouteMatch } from '../../types/route-match.type';
import type { Route } from '../../types/route.type';
import type { RouterFeature } from '../../types/router-feature.type';
import type { ServerPage } from '../../types/server-page.type';
import { SERVER } from '../../utils/build-flags/build-flags.utils';
import { DEV, warnUnmatched } from '../../utils/dev/dev.utils';
import { sameRecord } from '../../utils/equality/equality.utils';
import { loadDocument } from '../../utils/load-document/load-document.utils';
import { matchGuarded, NO_MATCH, Redirection, type MatchVisitor } from '../../utils/match/match.utils';
import { andThen, isThenable, rescue } from '../../utils/maybe-async/maybe-async.utils';
import { firstValues } from '../../utils/query/query.utils';
import { relativeHref } from '../../utils/relative-href/relative-href.utils';
import { distanceTo, trailOf } from '../../utils/trail/trail.utils';

/**
 * How long the first page waits, in milliseconds, before its redirect out of the application stops the loading of the
 * document a visitor asked for meanwhile.
 */
const LEAVING_DELAY = 1000;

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
export function sharedRecords(match: RouteMatch, from: RouterState): number {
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
 * segments and of their parents', the rest a `**` matches included, never the ones of the routes below.
 *
 * @param match - The match.
 * @param from - The page shown.
 * @param shared - How many routes they share (see {@link sharedRecords}).
 * @returns How many.
 */
export function keptRecords(match: RouteMatch, from: RouterState, shared: number): number {
  let kept = 0;
  while (kept < shared && sameRecord(match.levels[kept], from.match.levels[kept])) {
    kept++;
  }

  return kept;
}

/**
 * Starts the guarding of a navigation.
 *
 * @param from - The page it starts from.
 * @param type - The type of the navigation.
 * @param force - Whether the elements of the routes are created again.
 * @param signal - Aborted when another navigation supersedes it.
 * @param entry - The `id` of the history entry a move in the history goes to.
 * @returns The guarding.
 */
export function startRun(from: RouterState, type: Run['type'], force: boolean, signal: AbortSignal, entry?: string): Run {
  return {
    type,
    force,
    signal,
    from,
    deactivated: new Set(),
    hops: [],
    loads: new Map(),
    entry,
    replace: type === 'replace' || type === 'reload' || type === 'initial'
  };
}

/**
 * Extends the router with the guards and the redirects of its routes, once: the features relying on them
 * (`withPreloads()`, `withBases()`) bring them to an application giving no `withGuards()`.
 *
 * @param Base - The class of the router.
 * @returns The class running them, the one given when it does already.
 */
export function guarded(Base: typeof Router): typeof Router {
  if ('_decide' in Base.prototype) {
    return Base;
  }

  return class GuardedRouter extends Base {
    /**
     * Hides a page its guards let in once the document is left, kept by the browser to be shown again (its
     * back/forward cache): moving back would paint it before `pageshow`, whose listener loads it again.
     */
    private readonly _hide = ({ persisted }: PageTransitionEvent): void => {
      if (persisted && this._letIn()) {
        const { style } = document.documentElement;
        style.setProperty('visibility', 'hidden', 'important');
        // for what the page makes visible itself, a menu open: never `display`, which would lose the scroll
        style.setProperty('opacity', '0', 'important');
      }
    };

    /**
     * Injects into the guards and the preloads the values the root of the document gives.
     */
    private readonly _inject = ((token: Token<unknown>, options?: InjectOptions) => inject(this._document!, token, options as InjectOptions & { readonly merge?: false })) as GuardInject;

    /**
     * Starts the router, following the document left and shown again when the table has guards.
     *
     * @param owner - The document.
     * @returns As the router does.
     */
    public override [START](owner: Node | undefined): Promise<void> | undefined {
      const started = super[START](owner);
      if (this._guarded && this._navigation) {
        // the same listener added again, by a router started twice, is one
        addEventListener('pagehide', this._hide);
      }

      return started;
    }

    /**
     * Stops following the document.
     */
    public override [Symbol.dispose](): void {
      if (this._navigation) {
        removeEventListener('pagehide', this._hide);
      }

      super[Symbol.dispose]();
    }

    /**
     * Loads the document again when the browser shows it from its back/forward cache with a page its guards let in: no
     * `navigate` event tells the router, and a logout made by the server meanwhile would leave the page readable. With
     * no page too, left while the first one was guarded: the browser stopped what its guards waited for.
     *
     * N.B. Deliberate: the guards are not called again in place. The document comes back with its memory, the user its
     * services hold included, which a guard may read; loaded again, it is as the page of a guard the server sends with
     * `no-store`, which the browser never keeps.
     */
    protected override _restored(): void {
      if (this._letIn() || this._state.get() === INITIAL_STATE) {
        // the visitor accepted to leave this document: a `beforeunload` of the application asking again, answered no, would keep the page hidden
        addEventListener('beforeunload', event => event.stopImmediatePropagation(), { capture: true, once: true });
        loadDocument(this, location.href, true);
      } else {
        super._restored();
      }
    }

    /**
     * Tells whether a guard let the visitor in the page shown.
     *
     * @returns Whether a route shown has a `canMatch` or a `canActivate` guard.
     */
    private _letIn(): boolean {
      return this._state.get().match.records.some(({ canActivate, canMatch }) => canActivate.length || canMatch.length);
    }

    /**
     * Shows the first URL of the document once guarded as any navigation: refused it shows no route, redirected it
     * replaces its entry.
     *
     * N.B. Deliberate: a page the server rendered is guarded again. Its guards may let everyone in on the server and
     * decide in the browser (a token in `localStorage`), or have answered while `xd prerender` ran, for nobody; and what
     * they write into the services stays on the server. Its outlets keep the page meanwhile.
     *
     * @param navigation - The Navigation API of the document.
     * @param url - The first URL.
     * @param data - The data of its history entry.
     * @returns A promise fulfilled once a page is shown, rejected with what a guard throws without error page; superseded,
     *   once the navigation superseding it is over, whatever its guards still wait for, when it shows a page: when it
     *   shows none (refused, failed), the first URL is shown, as in a table without guards. A link to another document
     *   supersedes nothing: a file downloaded leaves the application where it is.
     */
    protected override async _first(navigation: Navigation, url: URL, data: unknown): Promise<void> {
      if (!this._guarded) {
        return super._first(navigation, url, data);
      }

      const { signal } = this._pending = new AbortController();
      const guarded = attempt(() => this._decide(startRun(this._state.get(), 'initial', false, signal), url, data));
      const superseded = new Promise<void>(resolve => {
        signal.addEventListener('abort', () => resolve(), { once: true });
      });
      const answer = await Promise.race([superseded, Promise.resolve(guarded).then(result => ({ result }), (error: unknown) => ({ error }))]);
      if (signal.aborted || !answer) {
        if (this._leaving) {
          // by a script loading another document, maybe a guard sending to a login page by itself: called again, it
          // would load that page again without end
          await Promise.resolve(guarded).catch(ignore);
          return;
        }

        return this._firstAgain(navigation, url, data);
      }

      this._pending = undefined;
      if ('error' in answer) {
        throw answer.error;
      }

      const { result } = answer;
      const shown = result === BLOCKED ? { ...NOTHING, url, data } : result;
      if (result !== BLOCKED && result.redirected) {
        const { href } = result.url;
        if (result.external) {
          if (this._leaving) {
            // the visitor asked for another document meanwhile, which this one would stop: a file downloaded is what
            // leaves the application where it is, and nothing tells it
            await new Promise(resolve => {
              setTimeout(resolve, LEAVING_DELAY);
            });
            if (!this._leaving || !this._isUnshown()) {
              return this._firstAgain(navigation, url, data);
            }
          }

          // the document is leaving: nothing is shown meanwhile
          loadDocument(this, href, true);
          return;
        }

        if (this._leaving) {
          // `navigate` would stop, in WebKit, the loading of the document the visitor asked for
          this._replaceUrl(navigation, href, result.data);
        } else {
          await finishedOf(navigation.navigate(href, { state: result.data, history: 'replace', info: new Passed(result) }), navigation).catch((error: unknown) => {
            // cancelled by a click leaving the document where it is too, its page is shown all the same
            if (!isCancellation(error)) {
              throw error;
            }
          });
        }
      }

      if (this._isUnshown()) {
        await this._commit(shown.url, shown.data, false, undefined, shown);
      }
    }

    /**
     * Guards the first URL again, once superseded, when no navigation showed a page.
     *
     * @param navigation - The Navigation API of the document.
     * @param url - The first URL.
     * @param data - The data of its history entry.
     * @returns A promise fulfilled once a page is shown, or the router disposed.
     */
    private async _firstAgain(navigation: Navigation, url: URL, data: unknown): Promise<void> {
      await this._waitForNext();
      if (this._isUnshown()) {
        const pending = this._begin(url, 'initial');
        await this._first(navigation, url, data).finally(() => this._end(pending));
      }
    }

    /**
     * Replaces the URL of the current entry, its `navigate` event left alone.
     *
     * @param navigation - The Navigation API of the document.
     * @param href - The URL.
     * @param state - The data of the entry, `undefined` for none.
     */
    private _replaceUrl(navigation: Navigation, href: string, state: unknown): void {
      const loading = this._loading;
      this._loading = true;
      history.replaceState(null, '', href);
      this._loading = loading;
      if (state !== undefined) {
        // WebKit throws for `undefined`
        navigation.updateCurrentEntry({ state });
      }
    }

    /**
     * Tells whether the first page is still to show.
     *
     * @returns Whether it is: never once the router is disposed.
     */
    private _isUnshown(): boolean {
      return !!this._navigation && this._state.get() === INITIAL_STATE;
    }

    /**
     * Shows the URL of the request of a page on the server once guarded as the first one of a browser. A redirection
     * renders no route: the page answers it.
     *
     * @param page - The page.
     * @param url - The URL of the request.
     * @returns Whether a guard refused the URL, `undefined` when the page answers a redirection.
     */
    protected override async _serve(page: ServerPage, url: URL): Promise<boolean | undefined> {
      // nothing of it in the bundle of the browser
      if (!SERVER || !this._guarded) {
        return super._serve!(page, url);
      }

      const run = startRun(this._state.get(), 'initial', false, page.signal ?? new AbortController().signal);
      const result = await attempt(() => this._decide(run, url, undefined));
      if (result !== BLOCKED && result.redirected) {
        page.status ??= run.status ?? 302;
        // a redirect out of the application, which only a guard asks for, keeps its origin
        page.location ??= result.external ? result.url.href : relativeHref(result.url);
        return undefined;
      }

      const blocked = result === BLOCKED;
      await this._commit(url, undefined, false, undefined, blocked ? NOTHING : result as Allowed);
      return blocked;
    }

    /**
     * Takes the navigation the router guarded and issues again, shown at once with what its guards decided.
     *
     * @param event - The event of the navigation.
     * @param url - Its destination.
     * @returns Whether it took the navigation.
     */
    protected override _resume(event: NavigateEvent, url: URL): boolean {
      const { info, signal } = event;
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
     * Takes the URL back to the one of the page shown, by a move in the history in a private window of Safari 26 too,
     * whose Navigation API knows no entry to go back to: to replace the entry of the page refused would leave that page
     * out of the history, the next move back skipping it.
     *
     * @returns A promise fulfilled once over, superseded included.
     */
    protected override async _revert(): Promise<void> {
      if (this._untracked) {
        const { urls, index } = trailOf(this._navigation!, this._untracked);
        const distance = distanceTo(urls, this._state.get().href, index, 1);
        if (distance) {
          await this._goBack(distance);
          return;
        }
      }

      await super._revert();
    }

    /**
     * Takes a navigation the router follows: allowed at once without redirect, it is intercepted and shown; else it is
     * prevented until its guards answer (see `_settle`), or guarded in place for a move in the history (see
     * `_guardInPlace`).
     *
     * N.B. A move in the history is never prevented, even when the browser lets it: WebKit loses its place in the
     * history, and Firefox joins the same move asked again to the one prevented, without its `info`.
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
      const run = startRun(this._state.get(), navigationType, force, controller.signal, navigationType === 'traverse' ? event.destination.id : undefined);
      const guarded = attempt(() => this._decide(run, url, data));
      if (!isThenable(guarded) && guarded !== BLOCKED && !guarded.redirected) {
        this._pending = undefined;
        this._intercept(event, url, () => this._commit(url, data, force, signal, guarded, types).finally(end), !!ticket?.keepScroll);
        return;
      }

      if (navigationType !== 'traverse') {
        event.preventDefault();
        if (ticket) {
          ticket.deferred = true;
        }

        this._settle(guarded, ticket, controller, navigationType, pending);
        return;
      }

      // aborted by the browser for a click that leaves the document where it is, which `_onNavigate` lets the others survive
      signal.addEventListener('abort', () => controller.abort(), { once: true });
      // read in the next task (see `_show`): a rejection is not one nobody handles
      Promise.resolve(guarded).catch(ignore);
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
     * @param pending - The navigation in progress, which it ends.
     */
    protected _settle(guarded: MaybeAsync<Allowed | typeof BLOCKED>, ticket: Ticket | undefined, controller: AbortController, type: NavigationType, pending: PendingNavigation): void {
      const { signal } = controller;
      const end = (): void => this._end(pending);
      // nothing else tells the error of a navigation without ticket, the one of a link
      const fail = (error: unknown): void => ticket ? ticket.fail(error) : reportError(error);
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
            this._stay();
            return;
          }

          if (result.external) {
            // out of the application, were the URL a path of its base: the document loads it, the router never routes it
            loadDocument(this, result.url.href, result.replace);
            ticket?.settle('redirected');
            end();
            return;
          }

          const navigation = this._navigation!;
          const info = new Passed(result, ticket?.viewTransition, ticket?.keepScroll);
          let finished: Promise<unknown>;
          if (result.redirected) {
            finished = finishedOf(navigation.navigate(result.url.href, { state: result.data, history: result.replace ? 'replace' : 'push', info }), navigation);
          } else if (type === 'reload') {
            finished = finishedOf(navigation.reload({ state: result.data, info }));
          } else {
            finished = finishedOf(navigation.navigate(result.url.href, { state: result.data, history: type === 'replace' ? 'replace' : 'push', info }), navigation);
          }

          finished.then(
            () => ticket?.settle(this._state.get().failure ? 'error' : result.redirected ? 'redirected' : 'done'),
            (error: unknown) => {
              if (isCancellation(error)) {
                ticket?.settle('cancelled');
              } else {
                fail(error);
              }
            }
          ).finally(end);
        },
        (error: unknown) => {
          if (signal.aborted) {
            return;
          }

          this._pending = undefined;
          this._stay();
          fail(error);
        }
      );
    }

    /**
     * Guards a move in the history, the address bar showing it meanwhile: shows it once the guards let it, else takes
     * the URL back to the one shown, or replaces the entry with the URL it was redirected to.
     *
     * N.B. It ends once the URL is back, not before: the browser would reset the focus of the page staying.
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
      try {
        const result = await guarded;
        if (controller.signal.aborted) {
          return;
        }

        this._pending = undefined;
        if (result === BLOCKED) {
          await this._revert();
        } else if (result.external) {
          loadDocument(this, result.url.href, true);
        } else if (result.redirected) {
          finishedOf(this._navigation!.navigate(result.url.href, { state: result.data, history: 'replace', info: new Passed(result) })).catch((error: unknown) => {
            if (!isCancellation(error)) {
              reportError(error);
            }
          });
        } else {
          await this._commit(url, data, force, signal, result, transition);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          this._pending = undefined;
          reportError(error);
          await this._revert();
        }
      }
    }


    /**
     * Calls the guards of a navigation to an URL: the `canMatch` ones of the routes its path reaches, the `canDeactivate`
     * ones of the routes it leaves (the innermost first), then the `canActivate` ones of the routes it enters, or keeps
     * with other parameters, and of the ones below (the outermost first), following the redirects. None for a change of
     * the query or the fragment alone. Once they let it go, `withPreloads()` gives the values of its routes.
     *
     * An error page shown in the place of a route leaves the routes above it in the page: their values are given all the
     * same, and one of them failing meanwhile shows its own error page.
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
      const recover = (error: unknown): MaybeAsync<Allowed> => {
        if (!(error instanceof Blamed)) {
          throw error;
        }

        // ends at the outermost route: only a route above the error page can fail again
        return rescue(() => this._allow(run, url, data, this._failure(error)), recover);
      };
      return rescue(() => this._guard(run, url, data), recover);
    }

    /**
     * Lets a navigation go, with the values of the routes whose elements it shows.
     *
     * @param run - The guarding.
     * @param url - The URL.
     * @param data - The data of its entry.
     * @param decided - The match, and the error page shown in the place of its last route.
     * @param context - Makes the context of the preloads: the one of the guards, when they answered.
     * @returns What the guards answer: at once when the values are there at once, else a promise.
     * @throws What a preload throws, with its route.
     */
    protected _allow(run: Run, url: URL, data: unknown, decided: Decided, context = this._context(run, url, this._pathOf(url)!, data)): MaybeAsync<Allowed> {
      const { match, failure } = decided;
      const { from } = run;
      const shown = shownIn(decided);
      const kept = run.force ? 0 : keptRecords(shown, from, sharedRecords(shown, from));
      // a redirect failing (a target out of the application, a loop) leaves the URL asked for, where the error page is
      // shown: no redirect to itself, which a server would answer in a loop
      const redirected = run.hops.length > 0 && !(failure && this._pathOf(url)! + url.search === run.hops[0]);
      return andThen(
        this._values?.(run, url, data, shown, kept, context) ?? NO_PRELOADS,
        (preloads): Allowed => ({ url, data, match, preloads, failure, force: run.force, redirected, replace: run.replace })
      );
    }


    /**
     * Makes what gives every guard and preload of a navigation its context: what they get alike is made once, at the
     * first one called.
     *
     * @param run - The guarding.
     * @param url - The URL guarded.
     * @param path - Its path.
     * @param data - The data of its entry.
     * @returns Makes the context of a route.
     */
    protected override _context(run: Run, url: URL, path: string, data: unknown): ContextOf {
      const { from } = run;
      let target: string | undefined;
      let query: Readonly<Record<string, string>>;
      let origin: string | undefined;
      let routes: readonly Route[] | undefined;
      let routed: readonly RouteRecord[] | RouteRecord | undefined;
      return (record, params, matched, left) => ({
        url: target ??= path + url.search + url.hash,
        path,
        params,
        query: query ??= firstValues(url.search),
        data,
        from: { url: origin ??= from.path + from.search + from.hash, path: from.path, params: left ?? from.match.params },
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
        inject: this._injectFor?.(matched ? record : record.parent) ?? this._inject,
        signal: run.signal,
        request: this._server?.request,
        response: this._response
      });
    }


    /**
     * Stops the navigation whose guards or preloads are running: it ends `cancelled`, and a move in the history, which
     * the browser already made, is taken back.
     *
     * @returns Whether one was running: never the first URL, which the application starts on.
     */
    public override cancel(): boolean {
      // an effect calling it depends on what it reads itself, not on the navigation in progress, which this one ends
      return Signal.subtle.untrack(() => {
        const pending = this._pending;
        if (!pending || this._navigating.get()?.navigationType === 'initial') {
          return false;
        }

        pending.abort();
        this._pending = undefined;
        this._stay();
        return true;
      });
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
      const context = this._context(run, url, path, data);
      // before the first navigation, after a first URL refused or out of the base (whose path `/` is no path of the
      // application), nothing let the visitor in; an error page shown is tried again, whatever changed
      if (!run.force && from.match !== NOTHING.match && !from.failure && path === from.path) {
        // the same path is the same match, whose guards answered already
        return this._allow(run, url, data, { match: from.match, preloads: NO_PRELOADS }, context);
      }

      const shown = path + url.search + url.hash;
      let refused = false;
      const visit: MatchVisitor = (record, levels) => andThen(
        blame(record, levels, () => this._sequence(record.canMatch.map(guard => () => this._call('canMatch', record, shown, () => guard(context(record, levels.at(-1)!)))), run.signal)),
        answer => {
          refused ||= answer === false;
          return answer;
        }
      );
      const matched = rescue(
        (): MaybeAsync<Decided | Redirection> => andThen(
          matchGuarded(this._records, path, visit),
          (match): Decided | Redirection => {
            if (match instanceof Redirection) {
              return match;
            }

            if (DEV && match === NO_MATCH && !this._server) {
              warnUnmatched(path);
            }

            // a path its guards let match nothing is refused: they may let it the next time
            return refused && match === NO_MATCH ? NOTHING : { match, preloads: NO_PRELOADS };
          }
        ),
        error => {
          if (!(error instanceof Blamed)) {
            throw error;
          }

          // the guards of the page left and of the routes above the error page are still to call: none of these is shown,
          // nor preloads, before they let it go
          return this._failure(error);
        }
      );
      return andThen(matched, decided => {
        if (decided instanceof Redirection) {
          return this._redirect(run, url, data, decided.target, decided.static, decided.status);
        }

        const match = shownIn(decided);
        const { records, levels, params } = match;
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
              checks.push(() => andThen(this._call('canDeactivate', record, shown, () => guard(this[ELEMENTS].get(record), context(record, params, records, from.match.levels[i]))), answer => {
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
            checks.push(() => blame(record, levels, () => this._call('canActivate', record, shown, () => guard(context(record, levels[i], records)))));
          }
        }

        return andThen(this._sequence(checks, run.signal), answer => {
          if (answer === true) {
            return this._allow(run, url, data, decided, context);
          }

          return answer === false ? BLOCKED : this._redirect(run, url, data, answer, false);
        });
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
        throw new Blamed(undefined, error, []);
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
        throw new Blamed(undefined, new Error(`The routes redirect in a loop: ${hops.join(' -> ')} -> ${this._pathOf(next)! + next.search}`), []);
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
      const url = URL.canParse(target) ? new URL(target) : undefined;
      if (!url || !/^https?:$/.test(url.protocol)) {
        throw new Blamed(undefined, new TypeError(`@xaendar/router: a guard redirects out of the application to an absolute http: or https: URL, not ${JSON.stringify(target)}`), []);
      }

      return { url, data: undefined, match: NO_MATCH, preloads: NO_PRELOADS, force: false, redirected: true, replace: run.replace, external: true };
    }

  };
}

/**
 * The feature of {@link withGuards}, one for every router.
 */
const GUARDS: RouterFeature = { order: 0, extend: guarded };

/**
 * Makes the router run the guards (`canMatch`, `canActivate`, `canDeactivate`) and the redirects (`redirectTo`) of its
 * routes. A table declaring one without it is refused when the router starts, with a `TypeError`: a guard left out would
 * let everything in. An application whose routes declare none leaves it out, and bundles none of it; one whose routes
 * preload values gives `withPreloads()`, which includes it.
 *
 * @returns The feature, for `provideRouter`.
 * @example
 * await provideRoot(provideRouter(routes, withGuards()));
 */
export function withGuards(): RouterFeature {
  return GUARDS;
}
