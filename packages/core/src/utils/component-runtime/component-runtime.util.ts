import { _createEffect as createEffect } from '@xaendar/reactivity';
import type { _ComponentRuntime } from '../../types/component-runtime.type';
import { getActiveRuntime, setActiveRuntime } from '../active-runtime/active-runtime.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { registerLeave } from '../leave/leave.util';
import { adoptResource } from '../resource-adoption/resource-adoption.util';
import { _readPageTransferState } from '../transfer-state/transfer-state.util';

/**
 * Returns the runtime the components and the custom directives create their effects and their components with.
 *
 * @returns The runtime in use: the one of the browser, unless another one replaced it.
 */
export function _getComponentRuntime(): _ComponentRuntime {
  // Created on the first read. It holds no `createComponent`: `createComponent` creates the component itself, so that an
  // application not creating any leaves the creation out of its bundle
  let runtime = getActiveRuntime();
  if (!runtime) {
    runtime = {
      effect: createEffect,
      getTransferState: _readPageTransferState,
      onLeave: registerLeave,
      // Read directly: under the flag, so that an application not rendered on the server leaves the adoption out
      adoptResource: HYDRATION ? adoptResource : undefined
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
