import { INITIAL_STATE, SHOWN, type Router } from '../../models/router/router.model';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { SwitchBaseOptions } from '../../types/switch-base-options.type';
import { findBase } from '../bases/bases.utils';

/**
 * Navigates to the page shown under another of the bases of `withBases()`: a switch of language. The path, the query,
 * the fragment and the data stay, and with them the elements, the scroll position and the focus; only `enter` runs.
 *
 * It adds an entry to the history, as the link to that page would: back gives the page in the language it was read in.
 * With `replace`, back leaves the page for the one before, whose URL is still under the base left: the language changes
 * back with it.
 *
 * @param router - The router of the document.
 * @param key - The key of the base, as given to `withBases()`.
 * @param options - Whether it replaces the current history entry, and its view transition.
 * @returns A promise fulfilled with how the navigation ended, as `router.navigate`'s: `same-url` for the base shown,
 *   which cancels a switch to another one still in progress. Rejected with what `enter` throws, nothing changing.
 * @throws {TypeError} For a key `withBases()` was not given, and before the router starts.
 *
 * @example
 * ```ts
 * // template: @for (language of languages; track language) { <button (click)="choose(language)">{language}</button> }
 * async choose(language: string): Promise<void> {
 *   await switchBase(this.router, language);
 * }
 * ```
 */
export function switchBase(router: Router, key: string, options?: SwitchBaseOptions): Promise<NavigationOutcome> {
  const { bases } = router['_options'];
  const base = bases?.get(key);
  if (base === undefined) {
    throw new TypeError(`@xaendar/router: switchBase() is given ${JSON.stringify(key)}, which is no key of the bases of withBases()`);
  }

  const state = router[SHOWN]();
  const pending = router.navigating();
  const leaving = pending && findBase(bases!, new URL(pending.url).pathname)?.[1] !== base;
  // without a page shown yet, there is none to stay on: the first one is asked for again
  if (base === router['_base'] && !(leaving && state === INITIAL_STATE)) {
    if (leaving) {
      router['_return']();
    }

    return Promise.resolve('same-url');
  }

  // while the first page is loading, the state has no URL yet: the one of the document is
  const { origin, pathname, search, hash } = new URL(state === INITIAL_STATE && pending ? pending.url : state.href);
  const shown = findBase(bases!, pathname);
  const url = origin + base + pathname.slice(shown ? shown[1].length : router['_base'].length) + search + hash;
  if (router['_navigation'] && router['_pathOf'](new URL(url)) === undefined) {
    // a document under none of the bases, which the router leaves to the browser
    router['_load'](url, !!options?.replace);
    return Promise.resolve('cancelled');
  }

  return router.navigate(url, { ...options, data: state.data, scroll: 'preserve' });
}
