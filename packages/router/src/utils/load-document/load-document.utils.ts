import type { Router } from '../../models/router/router.model';

/**
 * Loads a document, at an URL of the application too: `location.assign` and `location.replace` fire a `navigate` event
 * the router would intercept, or refuse for the URL shown. The URL the address bar shows already (a navigation
 * intercepted, whose lazy route failed) is loaded again: assigned, an URL with a fragment would only scroll.
 *
 * N.B. Deliberate: apart from the class of the router, so that only the features loading documents bundle it.
 *
 * @param router - The router of the document left.
 * @param href - The URL of the document.
 * @param replace - Whether it replaces the current entry of the history.
 */
export function loadDocument(router: Router, href: string, replace: boolean): void {
  router['_loading'] = router['_leaving'] = true;
  if (location.href === href) {
    // WebKit fires the event of a reload in a later task: `_onNavigate` ends the loading
    location.reload();
    return;
  }

  location[replace ? 'replace' : 'assign'](href);
  router['_loading'] = false;
}
