import { membersOf } from '@xaendar/internals/dom';
import { INITIAL_STATE, NOTHING, type Router } from '../../models/router/router.model';
import { autofocus, focusOn } from '../../utils/focus/focus.utils';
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
     * shown, the element the options name takes it. A move in the history and a reload, an URL with a fragment, where
     * the reader goes on from its element, and a change of the query of the page shown, whose focus stays, are left as
     * they are; so is the focus when no route is shown before nor after at the same path.
     *
     * @param event - The event of the navigation.
     * @param url - Its destination.
     * @param commit - Shows its page.
     * @param keepScroll - Whether it keeps the scroll position of the page.
     */
    protected override _intercept(event: NavigateEvent, url: URL, commit: () => Promise<void>, keepScroll = false): void {
      const from = this._state.get();
      const { navigationType } = event;
      if (navigationType === 'traverse' || navigationType === 'reload' || url.hash.length > 1 || from === INITIAL_STATE || (this._pathOf(url) === from.path && !from.failure && from.match !== NOTHING.match)) {
        super._intercept(event, url, commit, keepScroll);
        return;
      }

      event.intercept({
        scroll: 'manual',
        focusReset: 'manual',
        handler: () => Signal.subtle.untrack(() => this._show(event, url, commit, keepScroll)).then(shown => {
          if (shown && !(from.match === NOTHING.match && this._state.get().match === NOTHING.match && this._state.get().path === from.path)) {
            try {
              const { focus } = this._options;
              const target = typeof focus === 'function' ? focus() : findDeep(document, focus!);
              if (target || !autofocus(document, keepScroll)) {
                focusOn(target);
              }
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
    const { shadowRoot } = membersOf(element);
    const inner = shadowRoot && findDeep(shadowRoot, selector);
    if (inner) {
      return inner;
    }
  }

  return null;
}

/**
 * Makes the router give the focus to an element of the page a navigation shows, as a document loaded starts from its
 * top: a keyboard goes on from the new page instead of the link followed, and a screen reader reads from there. By
 * default it goes back to the `body`, or to the first element with `autofocus`.
 *
 * The element takes the focus once the outlets show the page, without scrolling, and gets `tabindex="-1"` when it
 * could not take it. Only for a navigation to another page (a link, `navigate`): a move in the history, a reload and an
 * URL with a fragment, whose element takes it, are left as without the feature, and a change of the query alone leaves
 * the focus where it is. A page without the element gives the focus to its first element with `autofocus`, scrolling to
 * it as without the feature, else back to the document, as the browser does: it never stays on the link followed. A
 * selector or a function throwing is reported (`reportError`), the page shown.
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
