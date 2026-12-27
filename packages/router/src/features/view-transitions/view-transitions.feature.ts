import { ignore, type Router } from '../../models/router/router.model';
import type { RouterFeature } from '../../types/router-feature.type';
import { distanceTo, trailOf } from '../../utils/trail/trail.utils';

/**
 * Extends the router with the view transitions of its navigations.
 *
 * @param Base - The class of the router.
 * @returns The class animating them.
 */
function animated(Base: typeof Router): typeof Router {
  return class AnimatedRouter extends Base {
    /**
     * Tells whether a navigation is animated with a view transition, and with which types.
     *
     * @param event - The event of the navigation.
     * @param asked - What `navigate` asked, `undefined` for what the feature says.
     * @returns The types of its view transition, `undefined` for none.
     */
    protected override _transition(event: NavigateEvent, asked: boolean | undefined): readonly string[] | undefined {
      if (!(asked ?? this._options.viewTransitions)) {
        return undefined;
      }

      const type = event.navigationType;
      if (type !== 'traverse') {
        return [`xd-${type}`];
      }

      return [`xd-${type}`, this._distance(event.destination) <= 0 ? 'xd-back' : 'xd-forward'];
    }

    /**
     * Tells how far a move in the history goes.
     *
     * @param destination - The entry it goes to. In a private window of Safari 26, whose Navigation API follows no
     *   navigation (see `_track`), neither its index nor the current entry tells it.
     * @returns The distance from the current entry, negative for a move back; `0` there for an entry the document does
     *   not know, one from before it was loaded again: a move back too (see `trailOf`).
     */
    private _distance({ index, url }: NavigationDestination): number {
      const navigation = this._navigation!;
      if (index !== -1 && !this._untracked) {
        return index - navigation.currentEntry!.index;
      }

      const trail = trailOf(navigation, this._untracked);
      return distanceTo(trail.urls, url, trail.index, -1);
    }

    /**
     * Shows the page of a navigation as the update of a view transition, in a browser with view transitions: at once
     * without types. The types are given where the browser takes them.
     *
     * @param show - Shows the page.
     * @param transition - The types of the view transition animating it, `undefined` for none.
     * @returns A promise fulfilled once the page is shown.
     */
    protected override async _reveal(show: () => void, transition: readonly string[] | undefined): Promise<void> {
      if (!transition || typeof document.startViewTransition !== 'function') {
        show();
        return;
      }

      // the outlets update with the state, the bindings reading it in a microtask, all before the new state is captured
      const update = (): Promise<void> => Promise.resolve(show());
      const viewTransition = typeof ViewTransition === 'function' && 'types' in ViewTransition.prototype
        ? document.startViewTransition({ update, types: [...transition] })
        : document.startViewTransition(update);
      // skipped (another one starts, the page is hidden), it rejects them: the page is shown all the same
      viewTransition.ready.catch(ignore);
      viewTransition.finished.catch(ignore);
      await viewTransition.updateCallbackDone;
    }
  };
}

/**
 * Animates the navigations with a view transition (`document.startViewTransition`), in the browsers with it: each one
 * has the type `xd-<navigationType>`, a move in the history `xd-back` or `xd-forward` too, for the CSS to tell them
 * apart. The first URL is never animated. `navigate` asks or skips it for one navigation (`viewTransition`).
 *
 * @param options - `onDemand`: animate only the navigations `navigate` asks it for (`viewTransition: true`).
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withViewTransitions());
 */
export function withViewTransitions(options?: { readonly onDemand?: boolean }): RouterFeature {
  return { order: 2, extend: animated, options: { viewTransitions: !options?.onDemand } };
}
