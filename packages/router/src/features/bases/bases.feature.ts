import { ABORTED, attempt, BLOCKED, INITIAL_STATE, type Allowed, type Router, type Run } from '../../models/router/router.model';
import type { MaybeAsync } from '../../types/guard.type';
import type { HrefOptions } from '../../types/href-options.type';
import type { PendingNavigation } from '../../types/pending-navigation.type';
import type { RouteTarget } from '../../types/route-path.type';
import type { RouterFeature } from '../../types/router-feature.type';
import { findBase, normalizeBases } from '../../utils/bases/bases.utils';
import { encodePath } from '../../utils/match/match.utils';
import { andThen, isThenable } from '../../utils/maybe-async/maybe-async.utils';
import { withGuards } from '../guards/guards.feature';

/**
 * Extends the router with several bases, one per variant of the application, the one shown changing in place.
 *
 * The change of variant (`enter`) is awaited as the last guard of the navigations to another base: the URL, the page
 * and the variant change together, or none does. The guards are therefore part of it, whatever the table declares.
 *
 * @param Base - The class of the router.
 * @returns The class following the navigations to every base.
 */
function rebased(Base: typeof Router): typeof Router {
  const Guarded = '_decide' in Base.prototype ? Base : withGuards().extend!(Base);

  return class RebasingRouter extends Guarded {
    /**
     * Whether the URLs of every base are pages of this document: `false` when neither its base nor its first URL is
     * of one given, the browser then loading the document of the others; `undefined` before the router starts and on
     * the server, where a page has the base of its request only.
     */
    private _following: boolean | undefined;
    /**
     * The base of the page shown, which `href` reads to run the bindings of the links again.
     */
    private readonly _shown = new Signal.State<string | undefined>(undefined);
    /**
     * The base of the variant `enter` was called for last, the one of the document at the start; `undefined` when it
     * failed.
     */
    private _entered: string | undefined;
    /**
     * What the last call of `enter` waits for, `undefined` once over.
     */
    private _entering: Promise<void> | undefined;

    /**
     * Makes the `href` of a link under the base shown, read as a signal: the bindings calling it run again when the
     * base changes.
     *
     * @param target - The target, as `navigate` takes it.
     * @param options - The query added and its handling.
     * @returns The path, query and fragment of the URL.
     */
    public override href<const Target extends string>(target: RouteTarget<Target>, options?: HrefOptions): string {
      this._shown.get();
      return super.href(target, options);
    }

    /**
     * Reads the base of the document, unless its first URL is under another of the bases (one page served for all of
     * them): the base is then the one of the URL, whose variant the first navigation enters.
     */
    protected override _readBase(): void {
      super._readBase();
      const given = this._base;
      const own = this._ownerOf(new URL(this._navigation?.currentEntry?.url ?? location.href));
      if (own) {
        this._move(own[1]);
      }

      this._following = !!own || [...this._options.bases!.values()].includes(given);
      this._entered = given;
      this._guarded ||= this._following;
    }

    /**
     * Reads the path of an URL from the base it is under, the one shown or another.
     *
     * @param url - The URL.
     * @returns The path, `undefined` for an URL under none of them.
     */
    protected override _pathOf(url: URL): string | undefined {
      if (this._following === undefined) {
        return super._pathOf(url);
      }

      const own = this._ownerOf(url);
      if (this._following) {
        return own && `/${encodePath(url.pathname.slice(own[1].length))}`;
      }

      return own ? undefined : super._pathOf(url);
    }

    /**
     * Makes the URL of a target under the base of the URL it starts from: the one shown but for the redirects, which
     * stay under the base of the URL redirected.
     *
     * @param target - The target.
     * @param options - The query added and its handling.
     * @param current - The URL shown or redirected, `undefined` for a path owing nothing to it.
     * @returns The URL.
     */
    protected override _resolve(target: string, options: HrefOptions | undefined, current: URL | undefined): URL {
      const shown = this._base;
      if (this._following && current && current.href !== this._state.get().href) {
        this._base = this._ownerOf(current)![1];
      }

      try {
        return super._resolve(target, options, current);
      } finally {
        this._base = shown;
      }
    }

    /**
     * Calls the guards and the preloads of a navigation, then enters the variant of the URL they let it show, before
     * that URL is.
     *
     * @param run - The guarding.
     * @param url - The URL.
     * @param data - The data of its entry.
     * @returns What the guards answer, rejected with what `enter` throws: the page, the URL and the base stay.
     */
    protected override _decide(run: Run, url: URL, data: unknown): MaybeAsync<Allowed | typeof BLOCKED> {
      // the target of a redirect is decided within the navigation redirected, which enters the variant it ends in
      if (!this._following || run.hops.length) {
        return super._decide!(run, url, data);
      }

      return andThen(super._decide!(run, url, data), result => {
        if (result === BLOCKED || result.external) {
          return result;
        }

        if (run.signal.aborted) {
          throw ABORTED;
        }

        return andThen(this._enter(this._ownerOf(result.url)![1]), () => result);
      });
    }

    /**
     * Intercepts a navigation as the router does, the focus staying where it is when only the base changes: the page
     * is the same, and the control changing its language is in it.
     *
     * @param event - The event of the navigation.
     * @param url - Its destination.
     * @param commit - Shows its page.
     * @param keepScroll - Whether it keeps the scroll position of the page.
     */
    protected override _intercept(event: NavigateEvent, url: URL, commit: () => Promise<void>, keepScroll = false): void {
      const { path, failure } = this._state.get();
      super._intercept(event, url, commit, keepScroll);
      if (this._following && !failure && this._pathOf(url) === path && this._ownerOf(url)![1] !== this._base) {
        event.intercept({ scroll: 'manual', focusReset: 'manual' });
      }
    }

    /**
     * Moves the application to the base of the page a navigation shows, right before its state.
     */
    protected override _apply(...shown: Parameters<Router['_apply']>): void {
      const own = this._following ? this._ownerOf(shown[0]) : undefined;
      if (own) {
        this._move(own[1]);
      }

      super._apply(...shown);
    }

    /**
     * Tells a navigation is over: when it entered a variant and showed nothing of it (superseded, cancelled, failed)
     * and no other is in progress, the variant of the page shown is entered again.
     *
     * @param pending - The navigation.
     */
    protected override _end(pending: PendingNavigation): void {
      super._end(pending);
      if (this._following && this._entered !== this._base) {
        // a navigation superseding this one begins in the task aborting it
        queueMicrotask(() => {
          if (this._navigation && !this._navigating.get() && this._entered !== this._base && this._state.get() !== INITIAL_STATE) {
            Promise.resolve(this._enter(this._base)).catch((error: unknown) => reportError(error));
          }
        });
      }
    }

    /**
     * Finds the base an URL is under.
     *
     * @param url - The URL.
     * @returns The key of the variant and its base, `undefined` for none.
     */
    private _ownerOf(url: URL): readonly [key: string, base: string] | undefined {
      return url.origin === this._origin ? findBase(this._options.bases!, url.pathname) : undefined;
    }

    /**
     * Makes a base the one of the application and of the document: what `href` makes and what the page resolves by
     * itself follow it.
     *
     * @param base - The base.
     */
    private _move(base: string): void {
      if (base === this._base) {
        return;
      }

      this._base = base;
      this._shown.set(base);
      let element = document.querySelector('base[href]');
      if (!element) {
        element = document.createElement('base');
        document.head.prepend(element);
      }

      element.setAttribute('href', base);
    }

    /**
     * Enters the variant of a base, unless it is the one entered last, whose call it then waits for.
     *
     * @param base - The base.
     * @returns A promise fulfilled once entered, rejected with what `enter` throws; nothing when it is at once.
     */
    private _enter(base: string): MaybeAsync<void> {
      if (this._entered === base) {
        return this._entering;
      }

      this._entered = base;
      this._entering = undefined;
      const entered = attempt(() => this._options.enterBase?.(findBase(this._options.bases!, base)![0], base));
      if (!isThenable(entered)) {
        return undefined;
      }

      // only the last call counts: one before it, over later, changes nothing
      const entering: Promise<void> = this._entering = Promise.resolve(entered).then(
        () => {
          if (this._entering === entering) {
            this._entering = undefined;
          }
        },
        (error: unknown) => {
          if (this._entering === entering) {
            // unknown now: whatever base comes next is entered
            this._entered = this._entering = undefined;
          }

          throw error;
        }
      );
      return entering;
    }
  };
}

/**
 * Serves several variants of the application from one build, each under its own base (`/en/`, `/it/`), and changes from
 * one to the other in place: a link, `navigate`, a move back or forward to an URL under another of the bases is a
 * navigation of the application, not a document to load. The router reads its path from that base, runs its guards and
 * its preloads as for any navigation to that path (none when only the base changes, the elements shown staying), then
 * awaits `enter`, and only then changes the URL, the page, the base and the `<base href>` of the document together. What
 * the router writes follows: `router.href()`, the links of `@@routerLink`, the head of `withHead()`. `switchBase()` goes
 * to the page shown under another base.
 *
 * `enter` changes the variant itself, its language: `setLocale` of `@xaendar/i18n`, the keys being the locales. It is
 * never called on the server, nor for the first URL of the browser, whose document starts in the right variant (unless
 * its `<base href>` is another base than the one of its URL). When it throws or rejects the navigation fails as with a
 * guard throwing: the page, the URL and the base stay. When the navigation is superseded, cancelled or fails after it,
 * it is called again with the variant shown; so of two calls the last one must win, as with `setLocale`.
 *
 * The values the routes shown preloaded stay when only the base changes: `router.refresh()` loads them again.
 *
 * It includes what `withGuards()` does, on which it relies, and makes `router.href()` read a signal: the binding of a
 * link runs again when the base changes. A `Content-Security-Policy` with `base-uri` must allow `'self'`. An URL under
 * none of the bases is out of the application; a document under none of them, its first URL neither, keeps its own base
 * and leaves the others to the browser.
 *
 * @param bases - The base of each variant, by its key, as its `<base href>`; when one starts with another, the longest
 *   one holding an URL is its own.
 * @param enter - Called with the key and the base of the variant before it is shown.
 * @returns The feature, for `provideRouter`.
 * @throws {TypeError} Without any base, and when two variants have the same.
 *
 * @example
 * ```ts
 * provideRouter(routes, withGuards(), withBases({ en: '/en/', it: '/it/' }, setLocale));
 * // template: <button (click)="switchBase(router, 'it')">Italiano</button>
 * ```
 */
export function withBases(bases: Readonly<Record<string, string>>, enter?: (key: string, base: string) => void | Promise<void>): RouterFeature {
  return { order: 12, extend: rebased, options: { bases: normalizeBases(bases), enterBase: enter } };
}
