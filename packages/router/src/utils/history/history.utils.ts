import { finishedOf, ignore, SHOWN, type Router } from '../../models/router/router.model';
import type { ProposedTarget, RouteTarget } from '../../types/route-path.type';
import { trailOf } from '../trail/trail.utils';

/**
 * Finds the history entry before the current one when it is a page of the application.
 *
 * @param router - The router of the document.
 * @returns The Navigation API, `undefined` without such an entry: the first entry, an entry out of the base or of a path
 *   the server answers, a server.
 */
function previous(router: Router): Navigation | undefined {
  const navigation = (globalThis as { navigation?: Navigation }).navigation;
  if (!navigation?.currentEntry) {
    return undefined;
  }

  const { urls, index } = trailOf(navigation, router['_untracked']);
  const url = urls[index - 1];
  if (!url) {
    return undefined;
  }

  // the router alone knows the bases of the application (`withBases()` gives it several)
  const path = router['_pathOf'](new URL(url));
  return path === undefined || router['_leftToServer'](path) ? undefined : navigation;
}

/**
 * Tells whether the history holds, right before the page shown, another page of the application: whether a "Back"
 * button of the page has somewhere to go without leaving it. A page opened from a link of another site, a bookmark
 * or a new tab has none, and a page out of the base of the application or of `withServerPaths()` is none. In a template or an effect, it runs
 * again at each navigation, and for an entry `history.pushState` adds for the page shown.
 *
 * @param router - The router of the document.
 * @returns Whether `back()` moves in the history, rather than navigating to its fallback.
 *
 * @example
 * ```ts
 * // template: <button (click)="goBack()">{canGoBack ? 'Back' : 'All orders'}</button>
 * // get canGoBack() { return canGoBack(this.router); }   goBack() { back(this.router, '/orders'); }
 * ```
 */
export function canGoBack(router: Router): boolean {
  // what tells a binding that the history moved: a navigation may keep the URL, and an entry made by a script the state
  router[SHOWN]();
  router['_entry'].get();
  return previous(router) !== undefined;
}

/**
 * Goes back to the page of the application the reader came from, as the back button does (its scroll position
 * restored, the guards asked), or navigates to a fallback when there is none: the page was opened from a link of
 * another site, a bookmark or a new tab, or from one of `withServerPaths()`, where the back button would leave the
 * application.
 *
 * @param router - The router of the document.
 * @param fallback - Where to go without a page to go back to, as `router.navigate` takes it: the root by default. It
 *   replaces the current history entry.
 * @returns Whether it moved in the history, `false` when it navigated to the fallback. What that navigation rejects
 *   with is reported, as for a link.
 */
export function back<const Target extends ProposedTarget>(router: Router, fallback: RouteTarget<Target> = '/' as RouteTarget<Target>): boolean {
  const navigation = previous(router);
  if (!navigation) {
    router.navigate(fallback, { replace: true }).catch((error: unknown) => reportError(error));
    return false;
  }

  if (router['_untracked']) {
    // the Navigation API does not know the page before
    history.back();
    return true;
  }

  // a guard keeping the page, or a newer navigation, rejects it: the browser reports a rejection nobody handles
  finishedOf(navigation.back()).catch(ignore);
  return true;
}
