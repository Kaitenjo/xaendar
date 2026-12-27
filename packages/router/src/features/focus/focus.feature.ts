import { INITIAL_STATE, type Router } from '../../models/router/router.model';
import type { RouterFeature } from '../../types/router-feature.type';

/**
 * Extends the router with the focus of the page a navigation shows.
 *
 * @param Base - The router to extend.
 * @returns The router moving the focus.
 */
function focusing(Base: typeof Router): typeof Router {
  return class FocusingRouter extends Base {
    /**
     * Intercepts a navigation to another page as the router does, keeping the focus for itself: once the page is
     * shown, the element the options name takes it. A move in the history and a reload, whose focus the browser
     * handles, an URL with a fragment, where the reader goes on from its element, and a change of the query of the page
     * shown, whose focus stays, are left as they are.
     *
     * @param event - The event of the navigation.
     * @param url - Its destination.
     * @param commit - Shows its page.
     * @param keepScroll - Whether it keeps the scroll position of the page.
     */
    protected override _intercept(event: NavigateEvent, url: URL, commit: () => Promise<void>, keepScroll = false): void {
      const from = this._state.get();
      const { navigationType } = event;
      if (navigationType === 'traverse' || navigationType === 'reload' || url.hash.length > 1 || from === INITIAL_STATE || (this._pathOf(url) === from.path && !from.failure)) {
        super._intercept(event, url, commit, keepScroll);
        return;
      }

      event.intercept({
        scroll: 'manual',
        focusReset: 'manual',
        handler: () => this._show(event, url, commit, keepScroll).then(() => {
          // nothing new shown: superseded, taken back, redirected elsewhere
          if (!event.signal.aborted && this._state.get() !== from) {
            try {
              const { focus } = this._options;
              focusOn((typeof focus === 'function' ? focus() : findDeep(document, focus!)) ?? findDeep(document, '[autofocus]'));
            } catch (error) {
              // the page is shown: a selector or a function throwing never fails its navigation
              reportError(error);
            }
          }
        })
      });
    }
  };
}

/**
 * Finds the first element a selector matches in a document or a shadow root, or in the open shadow roots it holds,
 * at any depth.
 *
 * @param root - The document, or the shadow root.
 * @param selector - The selector.
 * @returns The element, `null` when none matches.
 */
function findDeep(root: Document | ShadowRoot, selector: string): Element | null {
  const found = root.querySelector(selector);
  if (found) {
    return found;
  }

  for (const element of root.querySelectorAll('*')) {
    const inner = element.shadowRoot && findDeep(element.shadowRoot, selector);
    if (inner) {
      return inner;
    }
  }

  return null;
}

/**
 * Gives the focus to an element without scrolling to it, the navigation having scrolled the page: one that cannot
 * take it (a heading, a `<main>`) gets `tabindex="-1"` first.
 *
 * @param target - The element, none to give the focus back to the document, as the browser does for a page without
 *   `autofocus`: it never stays on the link followed, an element of the page left.
 */
function focusOn(target: Element | null | undefined): void {
  if (target instanceof HTMLElement) {
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
    }

    target.focus({ preventScroll: true });
    return;
  }

  // the element holding the focus, through the shadow roots (the walk of `deepActiveElement` of `@xaendar/internals`,
  // which the router does not depend on)
  let active = document.activeElement;
  try {
    while (active?.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
    }
  } catch {
    // happy-dom's `activeElement` of a shadow root the focus is not in throws, where the browser gives `null`, when the
    // element holding the focus is in another shadow root: `active`, a host in a shadow root, holds it itself
  }

  (active as Partial<HTMLElement> | null)?.blur?.();
}

/**
 * Makes the router give the focus to an element of the page a navigation shows, as a document loaded starts from its
 * top: a keyboard goes on from the new page instead of the link followed, and a screen reader reads from there. By
 * default the browser gives it to the `body`, or to the first element with `autofocus`.
 *
 * The element takes the focus once the outlets show the page, without scrolling, and gets `tabindex="-1"` when it
 * could not take it. Only for a navigation to another page (a link, `navigate`): a move in the history, a reload and an
 * URL with a fragment are left to the browser, and a change of the query alone leaves the focus where it is. A page
 * without the element gives the focus to its first element with `autofocus`, else back to the document, as the browser
 * does: it never stays on the link followed. A selector or a function throwing is reported (`reportError`), the page
 * shown.
 *
 * @param target - The element: a selector, looked for in the document and in the open shadow roots of the elements
 *   shown, or a function answering it. The first `h1` by default.
 * @returns The feature, for `provideRouter`.
 *
 * @example
 * ```ts
 * provideRouter(routes, withFocus());                // the heading of the page
 * provideRouter(routes, withFocus('main'));          // its main region
 * provideRouter(routes, withFocus(() => document.querySelector('app-shell')?.shadowRoot?.querySelector('main')));
 * ```
 */
export function withFocus(target: string | (() => Element | null | undefined) = 'h1'): RouterFeature {
  return { order: 9, extend: focusing, options: { focus: target } };
}
