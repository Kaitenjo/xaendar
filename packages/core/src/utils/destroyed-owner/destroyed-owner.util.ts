import type { _Context } from '../../types/context.type';
import { _scope, EMPTY_LAYOUT } from '../context/context.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * The context of the directives disconnected, until a host directive connects again: what they would create meanwhile
 * (code of theirs resuming after an `await`) has no context left to dispose of it.
 */
export const DISCONNECTED_CONTEXT: _Context = /* @__PURE__ */ _scope(null, EMPTY_LAYOUT);

/**
 * What `effect()` returns for an effect of a component or a directive destroyed: no effect is created, so there is
 * nothing to dispose.
 */
export function disposeNothing(): void {
  // No effect was created
}

/**
 * Refuses to create a component for a component or a directive destroyed: nothing would ever destroy it.
 *
 * @throws Always.
 */
export function throwDestroyedOwner(): never {
  throw new Error(DEV_MODE ? 'Cannot create a component from a component or a directive already destroyed: nothing would destroy it. Create it in onInit, which runs again once it is inserted again' : 'createComponent: owner destroyed');
}
