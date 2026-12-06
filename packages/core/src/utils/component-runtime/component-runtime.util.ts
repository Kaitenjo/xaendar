import { createEffect } from '../../models/effect/effect';
import type { _ComponentRuntime } from '../../types/component-runtime.type';
import { getActiveRuntime, setActiveRuntime } from '../active-runtime/active-runtime.util';
import { _createComponent } from '../create-component/create-component.util';
import { registerLeave } from '../leave/leave.util';
import { _readPageTransferState } from '../transfer-state/transfer-state.util';

/**
 * Returns the runtime the components and the custom directives create their effects and their components with.
 *
 * @returns The runtime in use: the one of the browser, unless another one replaced it.
 */
export function _getComponentRuntime(): _ComponentRuntime {
  // Created on the first read: the modules of the components import this one before the module of `_createComponent`
  // has run
  let runtime = getActiveRuntime();
  if (!runtime) {
    runtime = {
      effect: createEffect,
      createComponent: _createComponent,
      getTransferState: _readPageTransferState,
      onLeave: registerLeave
    };
    setActiveRuntime(runtime);
  }

  return runtime;
}

/**
 * Replaces the runtime the components and the custom directives create their effects and their components with.
 *
 * @param next - The runtime to use from now on.
 * @returns The runtime it replaces, to put back once done.
 */
export function _setComponentRuntime(next: _ComponentRuntime): _ComponentRuntime {
  const previous = _getComponentRuntime();
  setActiveRuntime(next);
  return previous;
}
