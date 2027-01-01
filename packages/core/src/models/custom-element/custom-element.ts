import { keys } from '@xaendar/common';
import { WRAPPED_ATTRIBUTE } from '@xaendar/internals';
import { membersOf } from '@xaendar/internals/dom';
import { EffectOptions, _queueUpdate as queueUpdate, _trackCreation as trackCreation } from '@xaendar/reactivity';
import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import { _CLIENT_ATTRIBUTE, _DISCARD_KEY, _HYDRATE_ATTRIBUTE, _HYDRATE_KEY, _SERVER_INPUTS_ATTRIBUTE, CREATION, DIRECTIVE_AFTER_RENDER, DIRECTIVE_CONNECT, DIRECTIVE_DISCONNECT, DIRECTIVE_RESUME, DIRECTIVE_STAGE, DIRECTIVE_SUSPEND, HYDRATE, INITIALIZE, INTERNAL_EXTENDS, INTERNAL_SHADOW_ROOT, IS_RENDERED, IS_SUSPENDED, OWN_CREATION, QUERIES, STARTS_LATER, WAITS_FOR_HYDRATION } from '../../costants';
import { isInputSignal } from '../../signals/input/input-instance.symbol';
import { INPUT_SIGNAL_SET_SYMBOL } from '../../signals/input/input-set.symbol';
import type { ElementQuery } from '../../signals/types/element-query.type';
import type { _Context } from '../../types/context.type';
import type { DeclaredEventMap } from '../../types/element-types/declared-event-map.type';
import type { ElementEventMap } from '../../types/element-types/element-event-map.type';
import type { RenderDefinition } from '../../types/render-definition.type';
import type { HostDirectives } from '../../types/web-component/host-directives.type';
import { adoptStyleSheets } from '../../utils/adopt-style-sheets/adopt-style-sheets.util';
import { claimShadowRoot, isClaimed, markClaimed, releaseClaim } from '../../utils/claim-nodes/claim-nodes.util';
import { classOf } from '../../utils/class-of/class-of.util';
import { _getComponentRuntime } from '../../utils/component-runtime/component-runtime.util';
import { _scope, addOwnCleanup, clear, EMPTY_LAYOUT, moveTo, releaseCleanup, renderComponent, resumeScope, suspendScope } from '../../utils/context/context.util';
import { CREATE_NODES } from '../../utils/create-nodes/create-nodes.util';
import { disposeNothing, throwDestroyedOwner } from '../../utils/destroyed-owner/destroyed-owner.util';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { DEVTOOLS } from '../../utils/devtools-hook/devtools-hook.util';
import { getWebComponentMetadata } from '../../utils/get-metadata/get-metadata.util';
import { _bindHost } from '../../utils/host-bindings/host-bindings.util';
import { checkExposedFields, createHostDirectives, NO_HOST_DIRECTIVE_MAP } from '../../utils/host-directive-hooks/host-directive-hooks.util';
import { endHydration, runRetries, startHydration } from '../../utils/hydrating-components/hydrating-components.util';
import { HYDRATION } from '../../utils/hydration-flag/hydration-flag.util';
import { cancelElementHydration, deferElementHydration, replayContractEvents, replayElementEvents } from '../../utils/hydration-triggers/hydration-triggers.util';
import { keepInstanceComponent, keepInstanceEffect, startInstanceCreations, stopInstanceCreations } from '../../utils/instance-creations/instance-creations.util';
import { _removeChildren, isFrameworkMove, isFrameworkRemoval, noteSuspension, outsideRemoval } from '../../utils/node-removal/node-removal.util';
import { _getRender, _hasTemplate } from '../../utils/render-registry/render-registry.util';
import { reportError } from '../../utils/report-error/report-error.util';
import { adoptHostServerStyle } from '../../utils/server-styles/server-styles.util';
import { STALE_REMOVAL } from '../../utils/stale-keys/stale-keys.util';
import { _parseState } from '../../utils/state-serialization/state-serialization.util';
import { runConnection } from '../../utils/try-scope/try-scope.util';
import type { CreatedComponent } from '../created-component/created-component';
import type { CustomDirective } from '../custom-directive/custom-directive';

/**
 * The options of the shadow root of a component declaring none, shared by all of them.
 */
const OPEN_SHADOW_ROOT: ShadowRootInit = /* @__PURE__ */ Object.freeze({ mode: 'open' });

/**
 * The components being connected, from the start of the effects its constructor created to the `afterRender` of its host
 * directives, or destroyed, each one by the code run for the previous one. One moved or put back meanwhile by that code
 * connects once that is over (see `CustomElement._xdRunWhole`).
 *
 * N.B. Deliberate, for speed: the list never shrinks, as emptying an array makes the next component allocate its memory
 * again. Do not set its `length`.
 */
const BUSY: (CustomElement | undefined)[] = [];

/**
 * How many slots of {@link BUSY} are in use.
 */
let busy = 0;

/**
 * Moves what a host directive of a component created into the context the component gives its host directives, which
 * the function is called on (see `HostDirectives.forEach`): a function of the module, as {@link connectHostDirective}.
 *
 * @param this - The context of the host directives.
 * @param directive - The directive.
 */
function stageHostDirective(this: _Context, directive: CustomDirective): void {
  directive[DIRECTIVE_STAGE](this);
}

/**
 * Runs the `onDestroy` of a component being destroyed, as outside of the removal destroying it (see `outsideRemoval`):
 * a node it removes with the DOM APIs suspends its components, as anywhere else.
 *
 * @param element - The component.
 */
function runOnDestroy(element: CustomElement): void {
  element.onDestroy?.();
}

/**
 * Runs the `onDisconnect` or the `onConnect` of a component suspended or resuming.
 *
 * @param element - The component.
 * @param suspending - `true` for `onDisconnect`, `false` for `onConnect`.
 */
function runConnectionHook(element: CustomElement, suspending: boolean): void {
  try {
    suspending ? element.onDisconnect?.() : element.onConnect?.();
  } catch (error) {
    reportError(error);
  }
}

/**
 * Stops a host directive of a component being destroyed, its error reported in a microtask so that the other ones stop too.
 *
 * @param directive - The directive.
 */
function disconnectHostDirective(directive: CustomDirective): void {
  try {
    directive[DIRECTIVE_DISCONNECT]();
  } catch (error) {
    reportError(error);
  }
}

/**
 * Warns, in development, that an element the server rendered is rendered again from scratch, its server inputs lost: it
 * holds an attribute the server writes, which its hydration removes, but it was not waiting to hydrate. The parser
 * created it after its class was defined, as a bundle loaded with `async` or by a classic script before the root of the
 * page lets it: the constructor then runs before the attributes and the declarative shadow root are parsed, and the
 * shadow root it attaches keeps the declarative one from attaching. A `<script type="module">` without `async` runs once
 * the page is parsed, its elements upgraded whole.
 *
 * N.B. A function of the module, as `restoreServerInputs`, so that an application not rendered on the server, or built
 * for production, leaves it out.
 *
 * @param element - The element connecting without hydrating.
 */
function warnUnhydratedServerElement(element: CustomElement): void {
  const members = membersOf(element);
  const attribute = members.hasAttribute(_SERVER_INPUTS_ATTRIBUTE) ? _SERVER_INPUTS_ATTRIBUTE : members.hasAttribute(_CLIENT_ATTRIBUTE) ? _CLIENT_ATTRIBUTE : null;
  if (attribute) {
    console.warn(`Xaendar: <${members.localName}> holds the ${attribute} attribute the server writes, but its class was defined before the parser created it, so it renders again without its server HTML and inputs: load the bundle with <script type="module"> without async, which runs once the page is parsed`);
  }
}

/**
 * Sets the inputs the server rendered the element with, when it is the root of a page rendered on the server, or a
 * component a static one renders: no template sets them in the browser, so `renderToString` writes them into the
 * `data-xd-inputs` attribute of the element, by the names of their properties. Read only while the element hydrates,
 * they are set into the input signals, the ones its host directives expose included, as `renderToString` set them, and
 * the attribute is removed, so that the element is the one the browser would render.
 *
 * N.B. The attribute is part of the HTML, which may not come from the server: a name that is not an input throws,
 * never assigned to the element, or HTML injected with it (`data-xd-inputs='{"innerHTML": …}'`) would write any property
 * of the element, its `innerHTML` or its prototype (`__proto__`) included. Do not assign the values to the properties.
 *
 * N.B. A function of the module, not a method: the bundler never leaves out a method, even one nothing calls, so a method
 * would keep the parsing of the transferred state in an application not rendered on the server, where the call under
 * `HYDRATION` is dropped. Do not turn it into a method of `CustomElement`.
 *
 * @param element - The element hydrating.
 * @throws When a name written into the attribute is not an input of the component.
 */
function restoreServerInputs(element: CustomElement): void {
  const members = membersOf(element);
  if (!members.hasAttribute(_SERVER_INPUTS_ATTRIBUTE)) {
    return;
  }

  const serialized = members.getAttribute(_SERVER_INPUTS_ATTRIBUTE)!;
  members.removeAttribute(_SERVER_INPUTS_ATTRIBUTE);
  const inputs = _parseState<Record<string, unknown>>(serialized);
  const names = keys(inputs);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const input: unknown = element[name as keyof CustomElement];
    if (!isInputSignal(input)) {
      throw new Error(`${classOf(element).name} does not declare an input named "${name}", written into its ${_SERVER_INPUTS_ATTRIBUTE} attribute`);
    }

    input.set(inputs[name], INPUT_SIGNAL_SET_SYMBOL);
  }
}

/**
 * Base class for all custom elements registered via `@WebComponent`.
 *
 * Extends `HTMLElement` with Shadow DOM support and the lifecycle hooks
 * required for signal-based rendering. Concrete component classes should
 * extend this class and be decorated with `@WebComponent`; a customized built-in element extends instead the class
 * `customElementOf` creates on the class of the native element it extends, which shares this prototype.
 *
 * N.B. Deliberate, so that the code of a component is written once for every class it may extend: the state of the
 * element is initialized by {@link INITIALIZE}, which the constructor of the classes of `customElementOf` calls too, and
 * the fields are only declared, instead of field initializers, which only the constructor of this class would run. Do not
 * initialize a field where it is declared.
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- merged with the interface typing its listeners, at the end of the module
export class CustomElement extends HTMLElement {
  /**
   * The queries of the element (see `createQuerySignal`), started each time it is inserted into the DOM, right after
   * the render, and stopped each time it is removed from it, after the context is cleared. They are never cleared, so
   * they survive the reconnections.
   *
   * N.B. Deliberate, to save memory: no property for none, a lone query as it is, an array of the exact length from the
   * second, and the queries themselves instead of two lists of functions starting and stopping them. Do not go back to
   * lists of callbacks, nor write an empty value: every component would hold it.
   */
  public declare [QUERIES]?: ElementQuery | ElementQuery[];
  /**
   * The host directives of the element (see {@link hostDirectives}), written only when it has some, as
   * {@link _xdHostDirectivesContext}: almost no component does.
   */
  private declare _xdHostDirectives?: HostDirectives;
  /**
   * The active template execution context for this component instance,
   * holding all identifier bindings and registered cleanup functions.
   */
  private declare _xdContext: _Context;
  /**
   * The context the host directives are connected to: it lives from the connection to the disconnection of the element,
   * disposing the effects of the directives. None for an element without host directives.
   */
  private declare _xdHostDirectivesContext?: _Context;
  /**
   * Where the element is in its life:
   * - `hydrating`: written by the server and not rendered in the browser yet, so it waits for its first render: its
   *   declarative shadow root holds the HTML of the server, or the component renders only in the browser (see
   *   {@link _CLIENT_ATTRIBUTE});
   * - `idle`: any other element not rendered yet, also in the document while its wrapper for another framework has
   *   not given it its inputs (see `WRAPPED_ATTRIBUTE`);
   * - `starting`: from the start of its connection to its `onInit`: the effects its constructor created and its host
   *   directives start, and a removal meanwhile, its `onInit` never run, runs no `onDestroy`;
   * - `rendering`: from its `onInit` to the start of its queries, the ones created so far, or to its removal
   *   when the render threw;
   * - `rendered`: from then to its removal from the DOM, a query signal created meanwhile starting at once (see
   *   {@link IS_RENDERED});
   * - `suspended`: removed from the document with the DOM APIs, its render, its state and its effects kept, the effects
   *   no longer watching the signals, until it is inserted again (see {@link disconnectedCallback});
   * - `destroyed`: removed by the framework, or before its `afterRender`, its effects and listeners disposed, its shadow
   *   root holding what it rendered until it is inserted again, if ever (see {@link connectedCallback}).
   *
   * Never `hydrating` in an application not rendered on the server (see `HYDRATION`), whose bundle has no hydration.
   */
  private declare _xdState: 'hydrating' | 'idle' | 'starting' | 'rendering' | 'rendered' | 'suspended' | 'destroyed';
  /**
   * Whether who holds the element is done with it while it is still in the document, during an exit animation: its
   * removal then destroys it (see `_DISCARD_KEY`). Written only then: no other element has the field.
   */
  private declare _xdDiscarded?: boolean;
  /**
   * Whether the `onDisconnect` of the component ran and its `onConnect` did not yet: until the end of its resumption,
   * during which its state is `rendered` already, and which its code may interrupt by removing or moving it (see
   * {@link _xdResume}). Written only once it is suspended: no other element has the field.
   */
  private declare _xdDisconnected?: boolean;
  /**
   * Whether the element was inserted while it was being connected or destroyed (see {@link BUSY}): it connects once that
   * is over. Written only then: no other element has the field.
   */
  private declare _xdInserted?: boolean;

  /**
   * What is bound to the component when `createComponent` created it: declared only, so that the ones of the templates
   * have no such field.
   */
  public declare [CREATION]?: CreatedComponent;
  /**
   * The root of the Web Component, where the content is rendered: the declarative shadow root of an element rendered on
   * the server, which `attachShadow` would empty, or a new one. `null` for a customized built-in element without a
   * template, which renders nothing: its content is the one its tag holds, which a shadow root would hide, and most of
   * the native elements accept no shadow root.
   */
  private declare _xdRoot: ShadowRoot | null;

  /**
   * Creates the element and the host directives declared by its `@WebComponent`, applied to it.
   *
   * @throws When a host directive is declared twice or exposes an input or an event it does not declare.
   */
  constructor() {
    super();
    this[INITIALIZE]();
  }

  /**
   * Optional lifecycle hook, invoked each time the element is inserted into the DOM, before the render:
   * the Shadow DOM is still empty.
   */
  public onInit?(): void;

  /**
   * Optional lifecycle hook, invoked each time the element is inserted into the DOM, right after the render:
   * the Shadow DOM tree has been built and its signal subscriptions set up.
   */
  public afterRender?(): void;

  /**
   * Creates a signal effect bound to the lifecycle of this component:
   * it is disposed automatically when the framework destroys the component.
   * It can be called at any time: in the constructor, in a field initializer, or in `onInit` before the first render.
   * One created before the first connection, in the constructor or in a field initializer, is created only when the
   * component is inserted, once its inputs are set, before `onInit`, and again each time the framework destroyed it and
   * it is inserted again, as `onInit` runs again, until its disposer is called: an element never inserted, as a clone,
   * subscribes nothing. Removed with the DOM APIs, the component is suspended, its effects with it, and resumes them
   * when it is inserted again (see `onDisconnect`): one created meanwhile (code resuming after an `await`) runs once,
   * then waits for it. Called once the framework destroyed the component, it creates nothing.
   *
   * @param fn - The side-effectful function to run. Any Signal read inside it
   *   is tracked as a dependency.
   * @param options - Optional settings forwarded to the underlying effect.
   * @returns A function that disposes the effect ahead of the disconnection. It does nothing when the effect is
   *   already disposed: when it is called a second time, or after the disconnection.
   */
  public effect(fn: NoArgsVoidFunction, options?: EffectOptions): () => void {
    // Code resuming once the component is removed: its context, cleared, would never dispose the effect
    if (this._xdState === 'destroyed') {
      return disposeNothing;
    }

    /*
      Before its first connection: created by the connection, so that an element never connected (a clone, an element
      created and dropped) subscribes nothing, and again by the one following a removal, since no code of the component
      runs again to create it
    */
    if (this._xdState === 'idle' || this._xdState === 'hydrating') {
      return keepInstanceEffect(this, fn, options);
    }

    // The effect itself is the cleanup: no function is created only to dispose it
    const effect = _getComponentRuntime().effect(fn, options);
    // Its first run destroyed the component, as one of its `onInit` removing it: its cleared context would never dispose it
    if ((this._xdState as CustomElement['_xdState']) === 'destroyed') {
      releaseCleanup(this._xdContext, effect);
      return disposeNothing;
    }

    addOwnCleanup(this._xdContext, effect);
    DEV_MODE && trackCreation(effect, this);
    // Created while the component is out of the document (code resuming after an `await`): it waits for it to resume
    if (this[IS_SUSPENDED]() && typeof effect !== 'function') {
      effect.suspend?.();
    }

    return () => releaseCleanup(this._xdContext, effect);
  }

  /**
   * Prepares the creation of a component this component owns (`owner` of `createComponent`), which is destroyed when the
   * framework destroys this component (see `onDestroy`), right after the effects created via {@link effect}, and whose
   * bindings are suspended while this component is (see `onDisconnect`). One created before the first connection is not
   * created again when the component is inserted again after the framework destroyed it: create it in `onInit`, which
   * runs at each render.
   *
   * @returns The getter of the current context of this component, the parent of the context of the component created.
   * @throws Once this component is destroyed: nothing would destroy the component.
   */
  public [OWN_CREATION](): NoArgsFunction<_Context> {
    if (this._xdState === 'destroyed') {
      throwDestroyedOwner();
    }

    if (this._xdState === 'idle' || this._xdState === 'hydrating') {
      keepInstanceComponent(this);
    }

    return () => this._xdContext;
  }

  /**
   * The custom directives declared by `hostDirectives` of `@WebComponent`, applied to this element, keyed by the class
   * of the directive: their properties and methods can be used by the component and by its template.
   * Empty when the component declares none.
   */
  public get hostDirectives(): HostDirectives {
    return this._xdHostDirectives ?? NO_HOST_DIRECTIVE_MAP as HostDirectives;
  }

  /**
   * Tells whether a value is an element of this class. For `CustomElement` itself, the element of any component, the
   * customized built-in ones included: their classes extend the class `customElementOf` creates on the class of their
   * tag, which shares the prototype of `CustomElement` without inheriting from it.
   *
   * @param value - The value.
   * @returns `true` when the value is an element of this class.
   */
  public static [Symbol.hasInstance](value: unknown): boolean {
    return this === CustomElement ? typeof value === 'object' && value !== null && INITIALIZE in value : Function.prototype[Symbol.hasInstance].call(this, value);
  }

  /**
   * Initializes the state of the element and creates the host directives declared by its `@WebComponent`, applied to it:
   * called by the constructor of this class and by the one of the classes `customElementOf` creates, which share its
   * prototype.
   *
   * @throws When a host directive is declared twice or exposes an input or an event it does not declare.
   */
  public [INITIALIZE](): void {
    this._xdContext = _scope(null, EMPTY_LAYOUT);
    const members = membersOf(this);
    const klass = classOf(this);
    this._xdState = HYDRATION && (members.shadowRoot || members.hasAttribute(_CLIENT_ATTRIBUTE)) ? 'hydrating' : 'idle';
    const metadata = getWebComponentMetadata(klass);
    const options = metadata?.[INTERNAL_SHADOW_ROOT];
    // Almost no component declares options: the others share the ones of a plain open root instead of an object each
    this._xdRoot = members.shadowRoot ?? (!metadata?.[INTERNAL_EXTENDS] || _hasTemplate(klass) ? this.attachShadow(options ? { ...options, mode: 'open' } : OPEN_SHADOW_ROOT) : null);
    
    const hostDirectives = createHostDirectives(this);
    if (hostDirectives.size) {
      this._xdHostDirectives = hostDirectives;
      this._xdHostDirectivesContext = _scope(null, EMPTY_LAYOUT);
      // Disposed with it by a removal before the connection, as the ones of the component (see `disconnectedCallback`)
      hostDirectives.forEach(stageHostDirective, this._xdHostDirectivesContext);
    }
  }

  /**
   * Starts the hydration of an element rendered on the server inside the shadow root of another component, once that
   * component has adopted the element and set its inputs, as inserting the element connects a component rendered in
   * the browser, or of an element whose trigger fires (see `deferElementHydration`). Does nothing once the element is
   * rendered, nor while it is out of the page: removed before its trigger fires, it waits for it again once inserted.
   */
  public [HYDRATE](): void {
    if (this._xdState === 'hydrating' && membersOf(this).isConnected) {
      this.connectedCallback();
    }
  }

  /**
   * Starts the hydration of an element rendered on the server in the light DOM of an element of a library independent
   * of core (see `_HYDRATE_KEY`), which calls it once it holds the element for good: the element is then hydrated as one
   * a component adopted, waiting still for the trigger its `@WebComponent` declares. Does nothing in an application not
   * rendered on the server, nor once the element is rendered.
   */
  public [_HYDRATE_KEY](): void {
    if (HYDRATION && this._xdState === 'hydrating') {
      markClaimed(this);
      this[HYDRATE]();
    }
  }

  /**
   * Destroys the component, once who took it out of the document with the DOM APIs forgets it (see `_DISCARD_KEY`): at
   * once while it is suspended, when it leaves the document while it is still there. The components inside it are
   * suspended on their own: the caller calls it on them too.
   *
   * @returns `true` when it was suspended, `false` when it destroyed nothing yet.
   */
  public [_DISCARD_KEY](): boolean {
    const suspended = this._xdState === 'suspended';
    if (suspended) {
      this._xdDestroy();
    } else if (this._xdState === 'rendered') {
      this._xdDiscarded = true;
    }

    return suspended;
  }

  /**
   * Tells whether the element still waits for its first render, so that the events on it are not replayed yet. The
   * replay passes over an element declaring `hydrate: 'never'`, and the ones inside it, before asking (see
   * `replayContractEvents`): they have no render to wait for.
   *
   * @returns `true` when it waits.
   */
  public [WAITS_FOR_HYDRATION](): boolean {
    return this._xdState === 'hydrating';
  }

  /**
   * Tells whether the element is rendered and has started its queries, so that a query signal created from now on,
   * lazily, starts at once instead of waiting for the next connection.
   *
   * @returns `true` from the start of the queries to the removal of the element.
   */
  public [IS_RENDERED](): boolean {
    return this._xdState === 'rendered';
  }

  /**
   * Tells whether the component is suspended (see `onDisconnect`), so that what it, or one of its host directives,
   * creates meanwhile waits for it to resume.
   *
   * @returns `true` while it is suspended.
   */
  public [IS_SUSPENDED](): boolean {
    return this._xdState === 'suspended';
  }

  /**
   * Tells whether the element has not started yet, waiting for its first connection or for its hydration: the effects
   * its host directives create meanwhile, called by its constructor, are kept until they start (see `CustomDirective`).
   *
   * @returns `true` until it starts.
   */
  public [STARTS_LATER](): boolean {
    return this._xdState === 'idle' || this._xdState === 'hydrating';
  }

  /**
   * Starts a host directive of a component being connected, the component being the one the function is called on (see
   * `HostDirectives.forEach`): a function of the class, so that starting them allocates neither a closure nor an
   * iterator. Does nothing once one started before removed the component or moved it: destroyed, its host directives
   * stopped.
   *
   * @param this - The component.
   * @param directive - The directive.
   */
  private static _xdConnectHostDirective(this: CustomElement, directive: CustomDirective): void {
    if (this._xdState === 'starting') {
      directive[DIRECTIVE_CONNECT](this._xdHostDirectivesContext!);
    }
  }

  /**
   * Tells a host directive of a component the component rendered, the component being the one the function is called on
   * (see {@link _xdConnectHostDirective}). Does nothing once the code run before removed the component.
   *
   * @param this - The component.
   * @param directive - The directive.
   */
  private static _xdRenderedHostDirective(this: CustomElement, directive: CustomDirective): void {
    if (this._xdState === 'rendered') {
      directive[DIRECTIVE_AFTER_RENDER]();
    }
  }

  /**
   * Suspends a host directive of a component being suspended, the component being the one the function is called on (see
   * {@link _xdConnectHostDirective}), running its `onDisconnect`, its error reported in a microtask so that the other
   * ones are suspended too. Does nothing once the code run before put the component back or destroyed it.
   *
   * @param this - The component.
   * @param directive - The directive.
   */
  private static _xdSuspendHostDirective(this: CustomElement, directive: CustomDirective): void {
    if (this._xdState !== 'suspended') {
      return;
    }

    try {
      directive[DIRECTIVE_SUSPEND]();
    } catch (error) {
      reportError(error);
    }
  }

  /**
   * Resumes a host directive of a component resuming, the component being the one the function is called on (see
   * {@link _xdConnectHostDirective}), running its `onConnect`, its error reported in a microtask so that the other ones
   * resume too. Does nothing once the code run before removed the component again.
   *
   * @param this - The component.
   * @param directive - The directive.
   */
  private static _xdResumeHostDirective(this: CustomElement, directive: CustomDirective): void {
    if (this._xdState !== 'rendered') {
      return;
    }

    try {
      directive[DIRECTIVE_RESUME]();
    } catch (error) {
      reportError(error);
    }
  }

  /**
   * Called by the browser engine each time the element is inserted into the DOM.
   *
   * An element rendered on the server inside the shadow root of another component waits for it: that component adopts
   * the element and sets its inputs, then starts its hydration (see {@link HYDRATE}), as it would insert it in the
   * browser. The root of a page starts it at once. Either one waits for the trigger its `@WebComponent` declares, if any,
   * and replays the events recorded meanwhile once it is hydrated, along with the ones the event contract recorded on the
   * page before the runtime was there.
   *
   * Sets the inputs the server rendered the element with, when it is the root of a page rendered on the server (see
   * {@link restoreServerInputs}) and the inline style the server moved into a `<style>` (see `adoptHostServerStyle`),
   * adopts the stylesheet registered for this component class (see `_defineRender`), if any,
   * and invokes `onInit`, if declared. Then triggers the render by invoking the compiler-generated render
   * function registered for it, which builds the Shadow DOM tree, or adopts the one the server rendered, and sets up
   * reactive signal subscriptions (a customized built-in element without a template renders nothing), then starts the
   * query signals, binds the attributes, the classes and the events declared by `@HostAttribute`
   * and `@HostListener`, and finally invokes `afterRender`, if declared.
   *
   * One inserted by its wrapper for another framework (Angular, a page Vue rendered on its server) waits until the
   * wrapper has given it its inputs: the wrapper removes the attribute telling so and calls this method again (see
   * `WRAPPED_ATTRIBUTE`).
   *
   * Mounted by a template inside a `@try`, its error is thrown by the template, which the `@try` catches (see
   * `runConnection`).
   *
   * An element inserted again after a removal with the DOM APIs resumes (see {@link _xdResume}): it renders nothing again.
   * One inserted again after the framework destroyed it renders again, its shadow root emptied of what it rendered
   * before. A component of that content does not: the browser connects it along with the element holding it, after the
   * element has emptied its shadow root, so it is no longer in the DOM, and stays destroyed.
   *
   * Called again while it is rendered, or once its render threw, and in the document, with no removal in between, it does
   * nothing: the framework moved it (see `_moveNode`), or happy-dom does that for an element it upgrades as it inserts
   * it, which would render twice.
   *
   * @throws When no render function is registered for this component class, when a field of the component has the name
   *   an input of a host directive is exposed with, and the error of the code of the component, unless a template mounts
   *   it inside a `@try`.
   */
  private connectedCallback(): void {
    /*
      Nothing to do for a reaction the browser runs late, once the element was removed again, nor for one run again with
      no removal in between (rendered, or its connection threw): the framework moved it, or happy-dom calls it twice for
      an element it upgrades as it inserts it, created before its class was defined or in another document. Moved by the
      code its connection runs, it connects again after it
    */
    if (!membersOf(this).isConnected) {
      return;
    }

    if (this._xdState === 'suspended') {
      this._xdResume();
    } else if (this[STARTS_LATER]() || this._xdState === 'destroyed') {
      if (BUSY.includes(this)) {
        this._xdInserted = true;
      } else {
        this._xdRunWhole(this._xdConnectReporting);
      }
    }
  }

  /**
   * Connects or destroys the element, then connects it when it was inserted meanwhile: the code run, of the component, of
   * a directive or of what it renders, moved it, which destroyed it and stopped its connection, or put it back. Connected
   * at its insertion, inside the step it interrupts, it would be started twice, the interrupted step going on over what
   * the connection rendered.
   *
   * @param step - Connects or destroys the element.
   * @throws The error of the connection, unless a template mounts the element inside a `@try`.
   */
  private _xdRunWhole(step: (this: CustomElement) => void): void {
    const depth = busy;
    busy = depth + 1;
    BUSY[depth] = this;
    try {
      step.call(this);
    } finally {
      // N.B. Deliberate: assignments, never a call, which would overflow too after a stack overflow
      BUSY[depth] = undefined;
      busy = depth;
      // Destroyed by the code its own connection runs, it is left to the end of that connection
      if (this._xdInserted && !BUSY.includes(this)) {
        this._xdInserted = false;
        // Still there: not through `connectedCallback`, whose wrappers (`@Provide`) ran at the insertion
        if (this._xdState === 'destroyed' && membersOf(this).isConnected) {
          this._xdRunWhole(this._xdConnectReporting);
        }
      }
    }
  }

  /**
   * Connects the element (see {@link _xdConnect}), its error handed to the template mounting it inside a `@try`.
   *
   * @throws The error of the connection, unless a template mounts the element inside a `@try`.
   */
  private _xdConnectReporting(): void {
    runConnection(() => DEV_MODE && DEVTOOLS.connection ? DEVTOOLS.connection(this, () => this._xdConnect()) : this._xdConnect());
  }

  /**
   * Called by the browser engine each time the element is removed from the DOM.
   *
   * Removed by the code of the application with the DOM APIs, a rendered element is suspended (see {@link _xdSuspend}),
   * and resumes when it is inserted again. Removed by the framework (see `_removeNode`), before its `afterRender`, or
   * once who holds it is done with it (see `_DISCARD_KEY`), it is destroyed: invokes `onDestroy`, if declared, then invokes
   * `context.clear()` to dispose the effects created via {@link effect} and all the other active signal subscriptions
   * and detach event listeners, and finally stops the query signals.
   *
   * The nodes of the template are not removed: a destroyed component's shadow root goes with it. When code outside
   * Xaendar inserts it again, it renders again, emptying its shadow root first (see {@link connectedCallback}).
   *
   * An element rendered on the server removed before hydrating, as the ones of a `@placeholder`, never started: only what
   * its constructor created is disposed. A component already destroyed, disconnected again by the element holding it
   * as that element empties its shadow root, has nothing left to dispose, nor has one removed while it waited for its
   * wrapper, which can still be inserted again.
   *
   * An element the framework moved, with the row of a `@for` or with `@@portal`, stays as it is (see `_moveNode`): it is
   * in its new place already when the browser tells it that it was disconnected, then that it is connected.
   */
  private disconnectedCallback(): void {
    if (isFrameworkMove() && membersOf(this).isConnected) {
      return;
    }

    switch (this._xdState) {
      case 'hydrating':
        clear(this._xdContext, false);
        stopInstanceCreations(this);
        this.hostDirectives.forEach(stopInstanceCreations);
        this._xdClearHostDirectivesContext();
        // Its trigger would keep the element observed, and held, for good
        if (HYDRATION && membersOf(this).hasAttribute(_HYDRATE_ATTRIBUTE)) {
          cancelElementHydration(this);
        }
        return;

      case 'idle':
      case 'destroyed':
        return;

      case 'suspended':
        // Inserted again and removed by the framework before the browser told it of the insertion (the block holding it
        // cleared by an effect of its component resuming): it is out of the document for good
        if (!isFrameworkRemoval()) {
          return;
        }
        break;

      case 'rendered':
        if (this._xdDiscarded) {
          // Inserted again, it renders again: who takes it then may move it
          this._xdDiscarded = false;
        } else if (!isFrameworkRemoval()) {
          // Removed by the code of the application, with the DOM APIs: it may be inserted again, as a library moving it does
          this._xdSuspend();
          return;
        }
    }

    this._xdDestroy();
  }

  /**
   * Destroys the component (see {@link disconnectedCallback}): invokes `onDestroy`, if declared and once its `onInit`
   * ran, then disposes it, with what `createComponent` bound to it.
   */
  private _xdDestroy(): void {
    this._xdRunWhole(this._xdDestroyNow);
  }

  /**
   * Destroys the component, see {@link _xdDestroy}.
   */
  private _xdDestroyNow(): void {
    const initialized = this._xdState !== 'starting';
    this._xdState = 'destroyed';
    // Inserted again, it renders again, resuming nothing
    if (this._xdDisconnected) {
      this._xdDisconnected = false;
    }

    // The component is disposed also when `onDestroy` throws, whose error is reported as the browser reports the one of
    // a reaction: thrown here, another DOM (happy-dom, where the tests run) throws it to the code removing the element,
    // which stops halfway
    try {
      initialized && outsideRemoval(runOnDestroy, this);
    } catch (error) {
      reportError(error);
    }

    outsideRemoval(CustomElement._xdDispose, this);
  }

  /**
   * Suspends again a component still suspended: what it rendered, ran again or resumed after its suspension (see
   * {@link _xdSuspend}). What is suspended already stays as it is.
   *
   * @param element - The component.
   */
  private static _xdSuspendAgain(element: CustomElement): void {
    if (element._xdState === 'suspended') {
      element._xdVisitContexts(suspendScope);
    }
  }

  /**
   * Suspends the component, removed from the document with the DOM APIs (see {@link disconnectedCallback}): invokes
   * `onDisconnect`, if declared, then suspends its context, its host directives and their context, and stops the query
   * signals. Its render, its state and its effects stay: the effects stop watching the signals, and every listener of
   * the window or of the document leaves, so that nothing outside of the component holds it, and a component never
   * inserted again is collected without being destroyed (see `suspendScope`).
   *
   * Removed again by its code while it resumes, `onDisconnect` runs only for the host directives whose `onConnect` ran,
   * and not for the component, whose `onConnect` is the last.
   *
   * Removed by what it is rendering, refreshing or resuming, it goes on past the suspension, which the bindings after that
   * point missed: it is suspended again once the run is over, among the effects, before the ones notified from now on.
   *
   * Put back into the document by an `onDisconnect`, of the component or of a directive, it resumes at once, then what
   * was still to suspend is resumed too; destroyed by one, it is over. Removed as its connection ends (see {@link BUSY}),
   * neither the component nor its host directives are told: it goes on if it is back in the document by then, and is
   * destroyed otherwise.
   */
  private _xdSuspend(): void {
    this._xdState = 'suspended';
    noteSuspension();
    queueUpdate(CustomElement._xdSuspendAgain, this);
    const told = !BUSY.includes(this);
    if (!this._xdDisconnected) {
      this._xdDisconnected = true;
      told && runConnectionHook(this, true);
    }

    this._xdVisitContexts(suspendScope);
    told && this.hostDirectives.forEach(CustomElement._xdSuspendHostDirective, this);
    if (this[IS_RENDERED]()) {
      this._xdVisitContexts(resumeScope);
    } else {
      this._xdDisconnectQueries();
    }
  }

  /**
   * Suspends or resumes the context of the component, then the one of its host directives, if any.
   *
   * @param visit - Suspends or resumes a context.
   */
  private _xdVisitContexts(visit: typeof suspendScope): void {
    visit(this._xdContext);
    if (this._xdHostDirectivesContext) {
      visit(this._xdHostDirectivesContext);
    }
  }

  /**
   * Resumes the component, inserted again after its suspension (see {@link connectedCallback}): the context of its host
   * directives, their `onConnect`, its own context, then its query signals, and finally `onConnect`, if declared. Every
   * effect watches the signals again, running at once when one it read changed meanwhile: an input set while the
   * component was out of the document is rendered now. Nothing renders again, and neither `onInit` nor `afterRender`
   * runs.
   *
   * An effect resuming, or the `onConnect` of a host directive, may remove the component again: no other `onConnect`
   * runs, and it is suspended again (see {@link _xdSuspend}), or destroyed by the framework, whose clearing the rest of
   * the visit passes over. One moving it leaves to the nested connection the rest of the resumption.
   */
  private _xdResume(): void {
    this._xdState = 'rendered';
    if (this._xdHostDirectivesContext) {
      resumeScope(this._xdHostDirectivesContext);
    }

    this.hostDirectives.forEach(CustomElement._xdResumeHostDirective, this);
    if (this._xdState === 'rendered') {
      resumeScope(this._xdContext);
    }

    if (this._xdState !== 'rendered') {
      return;
    }

    // Moved meanwhile: its nested connection resumed it to the end
    if (!this._xdDisconnected) {
      return;
    }

    const queries = this[QUERIES];
    if (Array.isArray(queries)) {
      for (let i = 0; i < queries.length; i++) {
        queries[i].connect();
      }
    } else if (queries) {
      queries.connect();
    }

    this._xdDisconnected = false;
    // Moved as its connection ends: not told of its removal, it is not told of its insertion
    if (!BUSY.includes(this)) {
      runConnectionHook(this, false);
    }
  }

  /**
   * Disposes a component being destroyed, after its `onDestroy` (see {@link _xdDestroy}): clears its context, stops its
   * host directives, a throwing one reported in a microtask so that the others stop too, clears their context, stops
   * the query signals, then releases what `createComponent` bound to it. Run as outside of the removal destroying it, as
   * `onDestroy` is: the `onDestroy` of the directives may remove nodes with the DOM APIs too.
   *
   * @param element - The component.
   */
  private static _xdDispose(element: CustomElement): void {
    clear(element._xdContext, false);
    stopInstanceCreations(element);

    // The host directives are stopped after the component, then their effects are disposed
    element.hostDirectives.forEach(disconnectHostDirective);

    element._xdClearHostDirectivesContext();
    element._xdDisconnectQueries();
    element[CREATION]?.release();
  }

  /**
   * Stops the query signals of the component, removed from the document: destroyed or suspended.
   */
  private _xdDisconnectQueries(): void {
    const queries = this[QUERIES];
    if (Array.isArray(queries)) {
      for (let i = 0; i < queries.length; i++) {
        queries[i].disconnect();
      }
    } else if (queries) {
      queries.disconnect();
    }
  }

  /**
   * Called by the browser engine, in place of `disconnectedCallback` and `connectedCallback`, when the element is
   * moved with `moveBefore`, as `@for` does with the rows it reuses: the element stays the same, with its render,
   * its state and its effects, so there is nothing to do.
   */
  private connectedMoveCallback(): void {
    // Declaring it is what keeps the element from being disconnected and connected again
  }

  /**
   * Called by the browser engine when the element, or one holding it, goes into another document, before its connection
   * there: the browser empties the stylesheets its shadow root adopted, which are the ones of a document. A component
   * keeping its render, suspended by the move or moved by the framework, adopts its own again, in the new document (see
   * `adoptStyleSheets`), as it does when it goes back; one still to render adopts them as it renders.
   */
  private adoptedCallback(): void {
    if (this._xdRoot && (this._xdState === 'suspended' || this._xdState === 'rendered')) {
      const styleSheets = _getRender(classOf(this))?.styleSheets;
      if (styleSheets) {
        adoptStyleSheets(this._xdRoot, styleSheets);
      }
    }
  }

  /**
   * Connects the element, see {@link connectedCallback}.
   *
   * @throws When no render function is registered for this component class, when a field of the component has the name
   *   an input of a host directive is exposed with, and the error of the code of the component.
   */
  private _xdConnect(): void {
    const state = this._xdState;
    // The guard of the whole hydration: without it, the bundle of an application not rendered on the server has none
    const hydrating = HYDRATION && state === 'hydrating';
    // Its wrapper for another framework inserted it before giving it its inputs, and connects it once it has
    if (hydrating ? this._xdWaitsForHydration() : state === 'idle' && membersOf(this).hasAttribute(WRAPPED_ATTRIBUTE)) {
      return;
    }

    if (DEV_MODE && HYDRATION && state === 'idle') {
      warnUnhydratedServerElement(this);
    }

    // Tested first: the bundler drops the hydration of an application not rendered on the server
    if (hydrating) {
      /*
        Its resources start from the values the server rendered it with until it is hydrated (see `resource`), unless it
        renders only in the browser (`data-xd-client` with a template: `ssr: { render: false }`), which the server never
        constructed: a customized built-in element without template holds the attribute too, but the server ran it
      */
      if (!membersOf(this).hasAttribute(_CLIENT_ATTRIBUTE) || !_hasTemplate(classOf(this))) {
        startHydration(this);
      }

      try {
        this._xdConnectNow(state);
      } finally {
        endHydration(this);
        /*
          Hydrated, or its code threw: the events recorded while it waited for its trigger are replayed either way, the
          recording stopped, or it would stop every event crossing the element for good, the ones on the children its
          parent listens to included
        */
        replayElementEvents(this);
      }
    } else {
      this._xdConnectNow(state);
    }
  }

  /**
   * Renders the element, or adopts the HTML the server rendered, once it waits for nothing (see {@link _xdConnect}).
   *
   * @param state - The state of the element before the connection.
   * @throws When no render function is registered for this component class, when a field of the component has the name
   *   an input of a host directive is exposed with, and the error of the code of the component.
   */
  private _xdConnectNow(state: CustomElement['_xdState']): void {
    // Read again rather than given: the bundler folds `HYDRATION` only where it is read, never through a parameter
    const hydrating = HYDRATION && state === 'hydrating';
    // Only a customized built-in element without a template has no shadow root, and no render function (see `_xdRoot`)
    const root = this._xdRoot;
    const klass = classOf(this);
    const definition = _getRender(klass);
    if (root && !definition) {
      throw new Error(`${klass.name} does not seem to have a Render Function`);
    }

    // The fields exist only once the constructors of the subclasses have run
    if (DEV_MODE && this._xdHostDirectivesContext) {
      checkExposedFields(this);
    }

    if (hydrating) {
      restoreServerInputs(this);
      // The root of a page, or a component a static one renders: no component adopting it took its inline style
      adoptHostServerStyle(this);
    }

    /*
      Waiting for its first render, it has a declarative shadow root unless it renders only in the browser, or it is a
      customized built-in element without a template: the server writes no shadow root with `data-xd-client`. Read here,
      the element keeps no field for it once hydrated
    */
    const serverRoot = hydrating && !membersOf(this).hasAttribute(_CLIENT_ATTRIBUTE);
    if (hydrating) {
      membersOf(this).removeAttribute(_CLIENT_ATTRIBUTE);
    }

    root && definition ? this._xdRender(root, definition, state, serverRoot) : this._xdStart();
    // Its code removed it meanwhile (an `onInit` calling `this.remove()`), or moved it (see `_xdRunWhole`): destroyed
    if (this._xdState !== 'rendering') {
      return;
    }

    // No code of the application runs while the queries start, so none is created meanwhile
    const queries = this[QUERIES];
    if (Array.isArray(queries)) {
      for (let i = 0; i < queries.length; i++) {
        queries[i].connect();
      }
    } else if (queries) {
      queries.connect();
    }

    // The query signals created from now on start at once (see `IS_RENDERED`)
    this._xdState = 'rendered';
    // Bound once the queries are up to date, so a `@HostAttribute` can read them
    _bindHost(this, this, this._xdContext);
    // The host directives, started before the component, see it rendered before it does
    this.hostDirectives.forEach(CustomElement._xdRenderedHostDirective, this);
    // Over: from now on, a removal tells the component, whose `afterRender` runs
    BUSY[busy - 1] = undefined;
    if (!this[IS_RENDERED]()) {
      // Removed by a `@HostAttribute` or by a host directive, and still out: destroyed, as by its render
      if (this[IS_SUSPENDED]()) {
        this._xdDestroy();
      }

      // What `_bindHost` bound once the component was destroyed
      clear(this._xdContext, false);
      return;
    }

    this.afterRender?.();
    // Hydrated: nothing keeps the marks of its adoption any longer
    if (hydrating) {
      releaseClaim(this);
      replayContractEvents();
    }
  }

  /**
   * Renders the template of the component into its shadow root, starting the host directives and the component once
   * the root is ready (see {@link _xdStart}).
   *
   * @param root - The shadow root of the element.
   * @param definition - The render function and the stylesheets registered for the class of the component.
   * @param state - The state of the element before the connection: one destroyed empties its shadow root first.
   * @param serverRoot - Whether the shadow root holds the HTML of the server, which the render adopts.
   * @throws The error of the code of the component.
   */
  private _xdRender(root: ShadowRoot, definition: RenderDefinition, state: CustomElement['_xdState'], serverRoot: boolean): void {
    const { render, styleSheets } = definition;
    if (styleSheets) {
      adoptStyleSheets(root, styleSheets);
    }

    // Destroyed, its shadow root holds what it rendered before its removal, moved along with it by code outside Xaendar
    if (state === 'destroyed' && root.firstChild) {
      _removeChildren(root);
    }

    /*
      The first render of an element rendered on the server adopts its nodes, any other one creates them.
      N.B. `HYDRATION` is read here although `serverRoot` is never `true` without it: the bundler does not carry the
      `false` it folds into `_xdConnect` over to a parameter, and would keep `claimShadowRoot`, the adoption of the nodes and
      the triggers of the hydration in an application not rendered on the server. Do not drop it
    */
    const nodeStrategy = HYDRATION && serverRoot ? claimShadowRoot(root) : CREATE_NODES;
    this._xdStart();
    // Removed or moved by its `onInit`: destroyed
    if (this._xdState !== 'rendering') {
      return;
    }

    /*
      The context of the render exists only once the render has ended: the effects and the components
      created in the constructor, in a field initializer or in onInit wait in a staging context,
      moved to the real one when the render has ended
    */
    const context = renderComponent(this, render, nodeStrategy);
    // Removed or moved by the code its render runs (a child's `onInit`): destroyed, its context is left to no one
    if (this._xdState !== 'rendering') {
      clear(context, false);
      return;
    }

    const staging = this._xdContext;
    this._xdContext = context;
    nodeStrategy.end(root, context);
    moveTo(staging, context);
  }

  /**
   * Starts the effects the constructor of the component created, its host directives, then the component, invoking its
   * `onInit`: right before its render, or alone for a customized built-in element without a template, whose effects and
   * components stay in the context they are created in.
   *
   * @throws The error of the code of the component.
   */
  private _xdStart(): void {
    this._xdState = 'starting';
    /*
      The effects its constructor created start once its inputs are set, before its host directives and its `onInit`, and
      again after a removal: started while it renders, the code they run creates effects and components as `onInit` does
    */
    startInstanceCreations(this, classOf(this).name, this._xdContext);
    // Removed or moved by one of them: destroyed
    if (this._xdState !== 'starting') {
      return;
    }

    // The host directives are started before the component, so its `onInit` finds them ready, in the context they have
    this.hostDirectives.forEach(CustomElement._xdConnectHostDirective, this);
    // Removed or moved by one of them
    if (this._xdState !== 'starting') {
      return;
    }

    this._xdState = 'rendering';
    this.onInit?.();
    // The resources disposed with it, if it removed the element, run nothing
    if (HYDRATION) {
      runRetries(this);
    }
  }

  /**
   * Tells whether an element rendered on the server waits to be hydrated. Inside the shadow root of another component, it
   * waits for that component to adopt it, then for the trigger its `@WebComponent` declares, whose firing removes the
   * attribute holding it. The root of a page waits only for its trigger, which hydrates it once it fires, and so does an
   * element holding its inputs in `data-xd-inputs` in the shadow root of a static component, which never adopts it. An
   * element removed before its trigger fired stopped waiting for it (see `cancelElementHydration`): inserted again, it
   * arms it again, and what the server wrote on it with an old state goes as it fires, as when `ClaimNodes` armed it.
   *
   * @returns `true` when the element waits.
   */
  private _xdWaitsForHydration(): boolean {
    return HYDRATION && (membersOf(this).getRootNode() instanceof ShadowRoot && !membersOf(this).hasAttribute(_SERVER_INPUTS_ATTRIBUTE) && !isClaimed(this)
      || deferElementHydration(this, () => {
        STALE_REMOVAL.remove?.(this);
        this[HYDRATE]();
      }));
  }

  /**
   * Clears the scope the host directives are connected to, if the component declares any, leaving the DOM as it is.
   */
  private _xdClearHostDirectivesContext(): void {
    if (this._xdHostDirectivesContext) {
      clear(this._xdHostDirectivesContext, false);
    }
  }

  /**
   * Optional lifecycle hook, invoked when the framework removes the element (a branch of an `@if` it belongs to, a row of
   * a `@for`, `destroy` of the reference `createComponent` returned), before the effects created via {@link effect} are
   * disposed, the components `createComponent` created for it are destroyed and the rendered content is removed. An
   * element removed with the DOM APIs is suspended instead (see `onDisconnect`): never inserted again, nothing outside
   * of it holds it, and it is collected without `onDestroy`. One removed or moved before its `afterRender`, by its own
   * code, by a host directive or by what it renders, is destroyed too, whoever removes it: without `onDestroy` when its
   * `onInit` did not run, and moved, it starts again once the code that moved it is over.
   */
  public onDestroy?(): void;

  /**
   * Optional lifecycle hook, invoked each time the element is removed from the document with the DOM APIs (`remove()`,
   * `insertBefore` of a library moving it, a view kept aside), which suspends it: its render, its state, its children
   * and its effects stay, the effects no longer watching the signals, until it is inserted again. Release here what the
   * component took outside of the framework (a listener of another element, a timer, an observer), and take it back in
   * `onConnect`. When the framework removes the element, `onDestroy` runs instead.
   */
  public onDisconnect?(): void;

  /**
   * Optional lifecycle hook, invoked each time the element is inserted again after a removal with the DOM APIs (see
   * `onDisconnect`), once its effects watch the signals again: never at the first insertion, which invokes `onInit` and
   * `afterRender`, which do not run again.
   */
  public onConnect?(): void;
}

/**
 * The listeners of the events of a component, typed by its class: the `detail` of its `@Event`s and of the change events
 * of its `@Model`s (see {@link DeclaredEventMap}), besides the native events. The generic overloads of `HTMLElement`
 * stay, for any other event.
 *
 * N.B. Deliberate: an interface merged with the class, in its module, since only a merged declaration types the
 * methods `HTMLElement` declares by `this`, the class of each component, with no code at run time. Do not move it to a
 * `.type.ts` file, nor declare the methods in the class, which would need a body. The events of the class have an
 * overload of their own, before the native ones: an output named like one (`input`) has its own `detail`, and in the code
 * of the class, where TypeScript does not know `this` yet, a native event stays typed. The one on {@link ElementEventMap}
 * comes last, for a name that may be of both. Do not put it first, nor alone: TypeScript would then compare the whole map
 * for every component, up to a second each.
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the N.B. above
export interface CustomElement {
  /**
   * Listens to an event the class of the component declares, its type read from the class.
   *
   * @param type - The name of the event: an `@Event` or the change event of a `@Model`.
   * @param listener - The listener, receiving the event.
   * @param options - The options of the listener.
   */
  addEventListener<Name extends keyof DeclaredEventMap<this>>(type: Name, listener: (this: this, event: DeclaredEventMap<this>[Name]) => unknown, options?: boolean | AddEventListenerOptions): void;
  /**
   * Listens to a native event of the element.
   *
   * @param type - The name of the event.
   * @param listener - The listener, receiving the event.
   * @param options - The options of the listener.
   */
  addEventListener<Name extends keyof HTMLElementEventMap>(type: Name, listener: (this: this, event: HTMLElementEventMap[Name]) => unknown, options?: boolean | AddEventListenerOptions): void;
  /**
   * Listens to an event whose name may be of either kind, such as the one a generic function receives.
   *
   * @param type - The name of the event: a native one, an `@Event` or the change event of a `@Model`.
   * @param listener - The listener, receiving the event.
   * @param options - The options of the listener.
   */
  addEventListener<Name extends keyof ElementEventMap<this>>(type: Name, listener: (this: this, event: ElementEventMap<this>[Name]) => unknown, options?: boolean | AddEventListenerOptions): void;
  /**
   * Listens to any event of the element.
   *
   * @param type - The name of the event.
   * @param listener - The listener.
   * @param options - The options of the listener.
   */
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  /**
   * Removes a listener of an event the class of the component declares, added with `addEventListener`.
   *
   * @param type - The name of the event.
   * @param listener - The listener.
   * @param options - The options the listener was added with.
   */
  removeEventListener<Name extends keyof DeclaredEventMap<this>>(type: Name, listener: (this: this, event: DeclaredEventMap<this>[Name]) => unknown, options?: boolean | EventListenerOptions): void;
  /**
   * Removes a listener of a native event added with `addEventListener`.
   *
   * @param type - The name of the event.
   * @param listener - The listener.
   * @param options - The options the listener was added with.
   */
  removeEventListener<Name extends keyof HTMLElementEventMap>(type: Name, listener: (this: this, event: HTMLElementEventMap[Name]) => unknown, options?: boolean | EventListenerOptions): void;
  /**
   * Removes a listener of an event whose name may be of either kind, added with `addEventListener`.
   *
   * @param type - The name of the event.
   * @param listener - The listener.
   * @param options - The options the listener was added with.
   */
  removeEventListener<Name extends keyof ElementEventMap<this>>(type: Name, listener: (this: this, event: ElementEventMap<this>[Name]) => unknown, options?: boolean | EventListenerOptions): void;
  /**
   * Removes a listener of any event added with `addEventListener`.
   *
   * @param type - The name of the event.
   * @param listener - The listener.
   * @param options - The options the listener was added with.
   */
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}
