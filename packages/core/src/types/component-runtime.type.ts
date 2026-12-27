import type { _ReactivityHost, _ServerResource, EffectOptions } from '@xaendar/reactivity';
import type { NoArgsVoidFunction } from '@xaendar/types';
import type { _createComponent } from '../utils/create-component/create-component.util';
import type { registerLeave } from '../utils/leave/leave.util';
import type { _readPageTransferState } from '../utils/transfer-state/transfer-state.util';
import type { Unlistener } from './unlistener.type';

/**
 * How the components and the custom directives create what is bound to their lifecycle: the effects of
 * `CustomElement.effect` and of `CustomDirective.effect`, the components of `createComponent`, where `getTransferState`
 * reads the transfer state, and what `onLeave` registers. The one of the browser is the default: the server rendering
 * replaces it while it runs the code of the components, so that an effect does not run, a component is not rendered into a
 * document the server does not have, and the transfer state is the one of the page being rendered. It is the host of the signals too
 * (`_ReactivityHost` of `@xaendar/reactivity`), which takes its `effect`, `resource`,
 * `adoptResource` and `adoptLater`.
 */
export type _ComponentRuntime = {
  /**
   * Creates an effect, returning what disposes it: the effect itself, or a function.
   *
   * N.B. Deliberate, to save memory: the scope of the component, or of the directive, keeps the effect itself among its
   * cleanups (see `Unlistener`), instead of a function created for each effect only to dispose it. Do not go back to
   * returning a function.
   */
  readonly effect: (fn: NoArgsVoidFunction, options?: EffectOptions) => Unlistener;
  /**
   * Creates a component bound to the context its owner returns, in place of the creation of the browser: only the server
   * rendering gives one. The one of the browser has none, so that `createComponent` alone links the creation and an
   * application not creating any component leaves it out of its bundle.
   */
  readonly createComponent?: typeof _createComponent;
  /**
   * Takes a resource created with an owner, in place of the effect the owner would run it with: only the server rendering
   * gives one, where effects never run, starting the resource before the `onInit` of its owner and waiting for it before
   * writing its shadow root. The one of the browser has none, so that a browser bundle links none of it. Returns what
   * disposes of the resource for good, its `[Symbol.dispose]()`: a resource disposed before its owner starts is never
   * started.
   */
  readonly resource?: (resource: _ServerResource, owner: object) => NoArgsVoidFunction;
  /**
   * Gives a resource, for its first params, the value the server rendered it with (see `adoptResource`), in place of a call of
   * its loader: only the one of the browser gives it, in an application rendered on the server.
   */
  readonly adoptResource?: _ReactivityHost['adoptResource'];
  /**
   * Keeps a resource whose first run found no params, to run it again before its component renders (see `adoptLater`), in
   * the runtime giving {@link adoptResource} only.
   */
  readonly adoptLater?: _ReactivityHost['adoptLater'];
  /**
   * Reads a value of the transfer state.
   */
  readonly getTransferState: typeof _readPageTransferState;
  /**
   * Registers the function called when the runtime is about to remove an element (see `onLeave`), in place of the
   * registration of the browser: only the server rendering gives one, registering nothing, as nothing is removed there.
   * The one of the browser has none, so that `onLeave` alone links the registration and an application not calling it
   * leaves it out of its bundle.
   */
  readonly onLeave?: typeof registerLeave;
};
