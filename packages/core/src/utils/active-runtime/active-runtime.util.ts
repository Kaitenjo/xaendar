import { _setReactivityHost } from '@xaendar/reactivity';
import type { _ComponentRuntime } from '../../types/component-runtime.type';

/**
 * The runtime in use, `undefined` until the components read it or the server rendering replaces it (see
 * `_getComponentRuntime`). Kept apart from the runtime of the browser, which imports the creation of the components, so
 * that `createComponent` reads it without bringing them into its bundle.
 */
let active: _ComponentRuntime | undefined;

/**
 * Returns the runtime in use, if one was created or set.
 *
 * @returns The runtime in use, or `undefined` before the first one.
 */
export function getActiveRuntime(): _ComponentRuntime | undefined {
  return active;
}

/**
 * Sets the runtime in use, which is the host of the signals of `@xaendar/reactivity` too: the standalone `effect()` goes
 * through it, and so do the resources, whichever package creates them.
 *
 * @param next - The runtime to use from now on: `undefined` (only in specs) makes the next read create the one of the
 *   browser again.
 */
export function setActiveRuntime(next: _ComponentRuntime | undefined): void {
  active = next;
  _setReactivityHost(next);
}
