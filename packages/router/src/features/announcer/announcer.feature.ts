import { INITIAL_STATE, NOTHING, VISUALLY_HIDDEN, type Router, type RouterState } from '../../models/router/router.model';
import type { RouterFeature } from '../../types/router-feature.type';

/**
 * Extends the router with the announcement of its pages.
 *
 * @param Base - The class of the router.
 * @returns The class announcing them.
 */
function announcing(Base: typeof Router): typeof Router {
  return class AnnouncingRouter extends Base {
    /**
     * The live region announcing the pages, once created.
     */
    private _announcer: HTMLElement | undefined;

    /**
     * Prepares the announcement of the page a navigation shows: the live region is appended to the document at the
     * first navigation after the first URL, before the page is shown, which a live region needs to speak. The page is
     * announced when the path changed, or an error page was shown or left: by its title when the routes give one or
     * the page changed it, else by its path.
     *
     * @param from - The state the navigation leaves.
     * @returns Announces the page once shown, given its state; `undefined` for the first URL.
     */
    protected override _announcement(from: RouterState): ((state: RouterState) => void) | undefined {
      if (from === INITIAL_STATE) {
        return undefined;
      }

      const titled = document.title;
      let announcer = this._announcer;
      if (!announcer) {
        announcer = this._announcer = document.createElement('div');
        announcer.setAttribute('aria-live', 'polite');
        announcer.setAttribute('aria-atomic', 'true');
        announcer.style.cssText = VISUALLY_HIDDEN;
        document.body.append(announcer);
      }

      return state => {
        // another page: another path, an error page shown or gone, or the page of an URL its guards refused at first
        if (state.path !== from.path || !state.failure !== !from.failure || (from.match === NOTHING.match && state.match !== NOTHING.match)) {
          // the title of the page shown, when the routes give it or the page changed it; never the one of the page left,
          // nor the one of the document a route without title got back
          announcer.textContent = document.title && (this.title() !== undefined || (document.title !== titled && document.title !== this._untitled)) ? document.title : state.path;
        }
      };
    }

    /**
     * Removes the live region with the router.
     */
    public override [Symbol.dispose](): void {
      super[Symbol.dispose]();
      this._announcer?.remove();
      this._announcer = undefined;
    }
  };
}

/**
 * The feature of {@link withAnnouncer}, one for every router.
 */
const ANNOUNCER: RouterFeature = { order: 3, extend: announcing };

/**
 * Announces each page to the screen readers, which a navigation without a page load tells nothing: a polite live
 * region, visually hidden, receives the title of the page when the routes give one or the page changed it, else its
 * path, when the path changed or an error page was shown or left (never for the first URL, a query, a fragment).
 * Leave it out only for an application announcing its pages itself.
 *
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withAnnouncer());
 */
export function withAnnouncer(): RouterFeature {
  return ANNOUNCER;
}
