import { Computed } from './models/computed/computed';
import { State } from './models/state/state';
import { Watcher } from './models/watcher/watcher';
import { currentComputed, hasSinks, hasSources, introspectSinks, introspectSources, untrack } from './subtle';
import { DEV_MODE, setDevMode } from './utils/dev-mode/dev-mode';
import { UNWATCHED, WATCHED } from './utils/watched-symbols/watched-symbols';

/**
 * Loads the Signals library by defining the `Signal` global object with the following properties:
 * - `State`: The `State` class for creating reactive state variables.
 * - `Computed`: The `Computed` class for creating derived reactive values.
 * - `Watcher`: The `Watcher` class for observing changes in signals.
 * - `subtle`: An object containing internal utility functions for working with signals, including:
 *  - `watched`, `unwatched`: The symbols naming the options of a `State` called when it gains its first sink and loses its last one.
 *  - `untrack`: Executes a function without tracking dependencies.
 *  - `currentComputed`: Returns the currently active `Computed` instance being evaluated, or `null` if none.
 *  - `introspectSources`: Returns the list of sources for a given `Computed` or `Watcher`.
 *  - `introspectSinks`: Returns the list of sinks for a given `State` or `Computed`.
 *  - `hasSinks`: Returns `true` if a given `State` or `Computed` has at least one sink.
 *  - `hasSources`: Returns `true` if a given `Computed` or `Watcher` has at least one source.
 *  - `Watcher`: The `Watcher` class for observing changes in signals.
 * 
 * This function should be called once to initialize the Signals library and make its API available globally. A `Signal`
 * defined already is left as it is.
 *
 * @param options - Optional configuration object.
 * @param options.devMode - When `true`, enables development mode, which logs the errors of the callbacks and the invalid
 *   state transitions. A build for production holds none of its code, so that there it does nothing.
 */
export function loadSignals(options?: { devMode?: boolean }): void {
  if (DEV_MODE) {
    setDevMode(options?.devMode ?? false);
  }

  /*
    Only a `Signal` of the page itself is kept: an element with that `id`, or a frame with that name, which the HTML of a
    comment may hold, is read from `globalThis` too, but as an inherited property, which the assignment covers
  */
  if (Object.hasOwn(globalThis, 'Signal') && globalThis.Signal) {
    return;
  }

  /*
    The global declaration is the public shape of the proposal, made nominal by a brand of its own: the classes of the
    implementation, nominal through their own `#` fields, are installed as the declared ones
  */
  globalThis.Signal = {
    State: State as unknown as typeof Signal.State,
    Computed: Computed as unknown as typeof Signal.Computed,
    subtle: {
      watched: WATCHED as symbol as typeof Signal.subtle.watched,
      unwatched: UNWATCHED as symbol as typeof Signal.subtle.unwatched,
      untrack,
      currentComputed: currentComputed as unknown as typeof Signal.subtle.currentComputed,
      introspectSources: introspectSources as unknown as typeof Signal.subtle.introspectSources,
      introspectSinks: introspectSinks as unknown as typeof Signal.subtle.introspectSinks,
      hasSinks: hasSinks as unknown as typeof Signal.subtle.hasSinks,
      hasSources: hasSources as unknown as typeof Signal.subtle.hasSources,
      Watcher: Watcher as unknown as typeof Signal.subtle.Watcher
    }
  };
}
