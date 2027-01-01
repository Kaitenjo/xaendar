import { membersOf } from '@xaendar/internals/dom';
import { EffectOptions, _trackCreation as trackCreation } from '@xaendar/reactivity';
import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import { DIRECTIVE_AFTER_RENDER, DIRECTIVE_CONNECT, DIRECTIVE_DISCONNECT, DIRECTIVE_ORDER, DIRECTIVE_RESUME, DIRECTIVE_STAGE, DIRECTIVE_SUSPEND, IS_SUSPENDED, OWN_CREATION, SET_DIRECTIVE_ELEMENT, SET_DIRECTIVE_EVENTS, STARTS_LATER } from '../../costants';
import type { _Context } from '../../types/context.type';
import { _getComponentRuntime } from '../../utils/component-runtime/component-runtime.util';
import { _scope, addOwnCleanup, clear, EMPTY_LAYOUT, moveTo, releaseCleanup } from '../../utils/context/context.util';
import { DISCONNECTED_CONTEXT, disposeNothing, throwDestroyedOwner } from '../../utils/destroyed-owner/destroyed-owner.util';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { _bindHost } from '../../utils/host-bindings/host-bindings.util';
import { keepInstanceEffect, startInstanceCreations, stopInstanceCreations } from '../../utils/instance-creations/instance-creations.util';
import { endDirective, startDirective } from '../../utils/leave/leave.util';
import type { CustomElement } from '../custom-element/custom-element';

/**
 * Base class for custom directives: behaviors applied to an existing HTML element
 * from a template, without owning its content.
 *
 * The template runtime starts the directive via `DIRECTIVE_CONNECT` once its inputs
 * have been bound and tears it down via `DIRECTIVE_DISCONNECT` when its context is
 * destroyed. Subclasses may declare the optional `onInit`, `afterRender` and `onDestroy` hooks.
 * Effects created via {@link CustomDirective.effect} are disposed automatically
 * on disconnection.
 */
export abstract class CustomDirective<T extends Element = Element> {
  /**
   * The order of the directive among the ones of its element (see `DIRECTIVE_ORDER`), set by the runtime before
   * `DIRECTIVE_CONNECT`: of two directives writing the same key of `class` or `style`, the one with the greater order
   * wins.
   */
  public [DIRECTIVE_ORDER] = 0;
  /**
   * The active template execution context for this directive instance,
   * holding all identifier bindings and registered cleanup functions.
   * Until the connection it is a staging context, holding the components created in the constructor or in a field
   * initializer, and the effects created once its element is set: they are moved to the context of the element when
   * the directive is connected. The effects created before are kept apart until then (see {@link effect}).
   */
  private _xdContext = _scope(null, EMPTY_LAYOUT);

  /**
   * Reference to the HTML Element the directive is applied
   */
  private _xdElement!: T

  /**
   * The events a host directive exposes, as a map from the name of the event the directive dispatches to the name it is
   * dispatched with on the host. `undefined` when the directive is applied from a template, which dispatches all of them.
   */
  private _xdExposedEvents?: ReadonlyMap<string, string>;

  /**
   * Whether the directive is suspended, from {@link DIRECTIVE_SUSPEND} to {@link DIRECTIVE_RESUME} (see
   * {@link IS_SUSPENDED}): its `onDisconnect` ran, and its `onConnect` did not yet.
   *
   * N.B. Deliberate, to save memory: declared only, so that a directive never suspended has no such field. Do not give it
   * a value, nor ask the component of the context: a directive `createComponent` applies has none.
   */
  private declare _xdSuspended?: boolean;

  /**
   * Whether the directive started, from its `onInit` to its `onDestroy`, which only then runs: a host directive whose
   * component is removed by one started before it has nothing to release.
   */
  private declare _xdInitialized?: boolean;

  /**
   * Sets the HTML element the directive is applied to, invoked by the
   * template runtime before `DIRECTIVE_CONNECT`.
   *
   * @param element - The element the directive is applied to.
   */
  public set [SET_DIRECTIVE_ELEMENT](element: T) {
    this._xdElement = element;
  }

  /**
   * Sets the events the directive exposes, invoked by the component the directive is a host directive of,
   * before `DIRECTIVE_CONNECT`.
   *
   * @param events - The map from the name of the event the directive dispatches to the name it is dispatched with
   *   on the component, shared by every instance of the component. The events it does not hold are not dispatched.
   */
  public set [SET_DIRECTIVE_EVENTS](events: ReadonlyMap<string, string>) {
    this._xdExposedEvents = events;
  }

  /**
   * Gets the HTML element the directive is applied on
   *
   * @returns element - The element the directive is applied to.
   */
  public get element(): T {
    return this._xdElement;
  }

  /**
   * Optional lifecycle hook, invoked when the template runtime starts the directive,
   * once its inputs have been bound.
   */
  public onInit?(): void;

  /**
   * Optional lifecycle hook, invoked once the element the directive is applied to has rendered. The directive of a
   * template is started after its element, which has already rendered, so it runs right after `onInit`. A host directive
   * is started before its component renders: this is the hook that finds the Shadow DOM of the component built, the
   * queries filled and the host attributes and listeners of the component bound, and it runs before the `afterRender` of
   * the component.
   */
  public afterRender?(): void;

  /**
   * Moves what the directive created before its connection into the context it will be connected to, invoked by the
   * component it is a host directive of once it is created: cleared with that context when the component is removed
   * before it connects them, while it waits for its hydration. Its connection to the same context keeps it.
   *
   * @param context - The context of the host directives of the component.
   */
  public [DIRECTIVE_STAGE](context: _Context): void {
    moveTo(this._xdContext, context);
    this._xdContext = context;
  }

  /**
   * Starts the directive, invoked by the template runtime once its inputs have been bound.
   * Invokes `onInit`, if declared, then binds the attributes, the classes and the events of the element declared by
   * `@HostAttribute` and `@HostListener`.
   *
   * @param context - The context of the element the directive is applied to: the effects created via {@link effect}
   *   and the components created by `createComponent` for this directive are registered on it, so they are disposed when it
   *   is cleared.
   */
  public [DIRECTIVE_CONNECT](context: _Context): void {
    // A host directive starts again with its component, which the framework may have destroyed while it was suspended
    if (this._xdSuspended) {
      this._xdSuspended = false;
    }

    // What was created before the connection waits in the staging context: it moves to the one of the element
    const staging = this._xdContext;
    this._xdContext = context;
    moveTo(staging, context);
    // The effects created before it starts start once its inputs are bound, before `onInit`
    if (!startInstanceCreations(this, this.constructor.name, context)) {
      // One of them destroyed the component it is a host directive of
      return;
    }

    // A handler `onInit` registers with `onLeave` marks the scope of the element, and goes once the directive stops
    startDirective(context, this);
    this._xdInitialized = true;
    try {
      this.onInit?.();
    } finally {
      endDirective();
    }

    // Destroyed by its `onInit`, as by one removing the component it is a host directive of while it connects
    if (this._xdContext !== DISCONNECTED_CONTEXT) {
      _bindHost(this, this._xdElement, context);
    }

    // Or by a `@HostAttribute`: what was bound since goes too
    if (this._xdContext === DISCONNECTED_CONTEXT) {
      clear(context, false);
    }
  }

  /**
   * Invokes `afterRender`, if declared, once the element the directive is applied to has rendered: invoked by the
   * component on its host directives at the end of its render, and by the template runtime on the directives of a
   * template right after {@link DIRECTIVE_CONNECT}. Does nothing once its `onInit` destroyed it.
   */
  public [DIRECTIVE_AFTER_RENDER](): void {
    if (this.afterRender && this._xdContext !== DISCONNECTED_CONTEXT) {
      // A handler `afterRender` registers with `onLeave` marks the scope of the element, as in `onInit`
      startDirective(this._xdContext, this);
      try {
        this.afterRender();
      } finally {
        endDirective();
      }
    }
  }

  /**
   * Suspends the directive, invoked as the component holding its element is removed from the document with the DOM APIs:
   * invokes `onDisconnect`, if declared, while the runtime suspends the effects created via {@link effect}, which keep
   * what they did. Does nothing while it is suspended: the component was removed again as it resumed, before the turn of
   * this directive.
   */
  public [DIRECTIVE_SUSPEND](): void {
    if (!this._xdSuspended) {
      this._xdSuspended = true;
      this.onDisconnect?.();
    }
  }

  /**
   * Resumes the directive, invoked as the component holding its element is inserted again after its suspension:
   * invokes `onConnect`, if declared, once the runtime resumed the effects created via {@link effect}. Does nothing once
   * it resumed: the component was moved as it resumed, and its nested connection resumed this directive.
   */
  public [DIRECTIVE_RESUME](): void {
    if (this._xdSuspended) {
      this._xdSuspended = false;
      this.onConnect?.();
    }
  }

  /**
   * Tells whether the directive is suspended, so that what it creates meanwhile waits for it to resume. A host directive
   * asks its component, which resumes the effects of its host directives before telling them.
   *
   * @returns `true` while it is suspended.
   */
  public [IS_SUSPENDED](): boolean {
    return this._xdExposedEvents === undefined ? this._xdSuspended === true : (this._xdElement as unknown as CustomElement)[IS_SUSPENDED]();
  }

  /**
   * Disconnects the directive, invoked by the template runtime when its context is destroyed,
   * before the effects created via {@link effect} are disposed by the clearing of the context.
   * Invokes `onDestroy`, if declared.
   */
  public [DIRECTIVE_DISCONNECT](): void {
    try {
      if (this._xdInitialized) {
        this._xdInitialized = false;
        this.onDestroy?.();
      }
    } finally {
      // Cleared by the runtime: what the directive would create from now on would never be disposed
      this._xdContext = DISCONNECTED_CONTEXT;
      // The effects created before it started, disposed with its context: a host directive connecting again creates them
      stopInstanceCreations(this);
    }
  }

  /**
   * Creates a signal effect bound to the lifecycle of this directive:
   * it is disposed automatically when the directive is disconnected.
   * It can be called at any time: in the constructor, in a field initializer, or in `onInit`. One created in the
   * constructor or in a field initializer starts when the directive starts, once its inputs are bound and its element
   * set, before `onInit`: the directive of an element never inserted subscribes nothing. So does one a host directive
   * creates before its component starts, called by the constructor of the component; it starts again each time the
   * component is inserted again after the framework destroyed it. While the component holding the element is suspended,
   * removed with the DOM APIs, the effect is suspended too, and resumes with it (see `onDisconnect`): one created
   * meanwhile (code resuming after an `await`) runs once, then waits for it.
   *
   * @param fn - The side-effectful function to run. Any Signal read inside it
   *   is tracked as a dependency.
   * @param options - Optional settings forwarded to the underlying effect.
   * @returns A function that disposes the effect ahead of the disconnection. It does nothing when the effect is
   *   already disposed: when it is called a second time, or after the disconnection.
   */
  public effect(fn: NoArgsVoidFunction, options?: EffectOptions): () => void {
    // Code resuming once the directive is disconnected: its context, cleared, would never dispose the effect
    if (this._xdContext === DISCONNECTED_CONTEXT) {
      return disposeNothing;
    }

    /*
      Created by its constructor or a field initializer, before the runtime sets its element, or, for a host directive,
      before its component starts, by the constructor of the component: started by the connection
    */
    if (this._xdElement === undefined || (this._xdExposedEvents !== undefined && (this._xdElement as unknown as CustomElement)[STARTS_LATER]())) {
      return keepInstanceEffect(this, fn, options);
    }

    // The effect itself is the cleanup: no function is created only to dispose it
    const effect = _getComponentRuntime().effect(fn, options);
    // Its first run destroyed the directive, with the component holding it: nothing would dispose it
    if (this._xdContext === DISCONNECTED_CONTEXT) {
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
   * Prepares the creation of a component this directive owns (`owner` of `createComponent`), which is destroyed when this
   * directive is disconnected, right after the effects created via {@link effect}, and whose bindings are suspended while
   * the component holding the element is (see `onDisconnect`).
   *
   * @returns The getter of the current context of this directive, the parent of the context of the component created.
   * @throws Once this directive is disconnected: nothing would destroy the component.
   */
  public [OWN_CREATION](): NoArgsFunction<_Context> {
    if (this._xdContext === DISCONNECTED_CONTEXT) {
      throwDestroyedOwner();
    }

    return () => this._xdContext;
  }

  /**
   * Dispatches an event on the element the directive is applied to.
   * Used by the `@Event` outputs declared by the directive.
   *
   * A host directive dispatches only the events its component exposes, under the name they are exposed with.
   *
   * @param event The event to dispatch.
   * @returns `false` if the event is cancelable and a listener canceled it, `true` otherwise.
   */
  public dispatchEvent(event: CustomEvent): boolean {
    // Only a directive applied from a template has no map: a host directive with an empty one exposes nothing
    if (this._xdExposedEvents === undefined) {
      return membersOf(this._xdElement).dispatchEvent(event);
    }

    const name = this._xdExposedEvents.get(event.type);
    if (!name) {
      return true;
    }

    return membersOf(this._xdElement).dispatchEvent(name === event.type ? event : new CustomEvent(name, {
      detail: event.detail,
      bubbles: event.bubbles,
      cancelable: event.cancelable,
      composed: event.composed
    }));
  }

  /**
   * Optional lifecycle hook, invoked when the context of the directive is destroyed,
   * before the effects created via {@link effect} are disposed and the components `createComponent` created for it are
   * destroyed, once its `onInit` ran: a host directive whose component is removed before has nothing to release.
   */
  public onDestroy?(): void;

  /**
   * Optional lifecycle hook, invoked each time the component holding the element of the directive is removed from the
   * document with the DOM APIs (`remove()`, `insertBefore` of a library moving it), which suspends it: its render, its
   * state and its effects stay, the effects no longer watching the signals, until it is inserted again. Release here
   * what the directive took outside of the framework (a listener of another element, a timer, an observer), and take it
   * back in `onConnect`. When the framework removes the element, `onDestroy` runs instead.
   */
  public onDisconnect?(): void;

  /**
   * Optional lifecycle hook, invoked each time the component holding the element of the directive is inserted again
   * after a removal with the DOM APIs (see `onDisconnect`), once its effects watch the signals again: never at the first
   * insertion, which invokes `onInit`.
   */
  public onConnect?(): void;
}
