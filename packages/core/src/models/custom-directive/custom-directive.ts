import type { Constructor, NoArgsVoidFunction } from '@xaendar/types';
import { DIRECTIVE_AFTER_RENDER, DIRECTIVE_CONNECT, DIRECTIVE_DISCONNECT, DIRECTIVE_ORDER, DIRECTIVE_RESUME, DIRECTIVE_STAGE, DIRECTIVE_SUSPEND, SET_DIRECTIVE_ELEMENT, SET_DIRECTIVE_EVENTS, STARTS_LATER } from '../../costants';
import { EffectOptions } from '../../signals/types/effect-options.type';
import type { _Context } from '../../types/context.type';
import type { ComponentRef } from '../../types/create-component/component-ref.type';
import type { CreateComponentOptionsWithOptionalTarget } from '../../types/create-component/create-component-options-with-optional-target.type';
import { _getComponentRuntime } from '../../utils/component-runtime/component-runtime.util';
import { _scope, addOwnCleanup, EMPTY_LAYOUT, moveTo, releaseCleanup } from '../../utils/context/context.util';
import { _bindHost } from '../../utils/host-bindings/host-bindings.util';
import { DISCONNECTED_CONTEXT, disposeNothing, throwDestroyedOwner } from '../../utils/destroyed-owner/destroyed-owner.util';
import { keepInstanceEffect, releaseInstanceEffect, startInstanceCreations } from '../../utils/instance-creations/instance-creations.util';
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
   * Allows accessing the members of subclasses through an index signature.
   */
  [key: string]: unknown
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
  private _context = _scope(null, EMPTY_LAYOUT);

  /**
   * Reference to the HTML Element the directive is applied
   */
  private _element!: T

  /**
   * The events a host directive exposes, as a map from the name of the event the directive dispatches to the name it is
   * dispatched with on the host. `undefined` when the directive is applied from a template, which dispatches all of them.
   */
  private _exposedEvents?: ReadonlyMap<string, string>;

  /**
   * Sets the HTML element the directive is applied to, invoked by the
   * template runtime before `DIRECTIVE_CONNECT`.
   *
   * @param element - The element the directive is applied to.
   */
  public set [SET_DIRECTIVE_ELEMENT](element: T) {
    this._element = element;
  }

  /**
   * Sets the events the directive exposes, invoked by the component the directive is a host directive of,
   * before `DIRECTIVE_CONNECT`.
   *
   * @param events - The map from the name of the event the directive dispatches to the name it is dispatched with
   *   on the component, shared by every instance of the component. The events it does not hold are not dispatched.
   */
  public set [SET_DIRECTIVE_EVENTS](events: ReadonlyMap<string, string>) {
    this._exposedEvents = events;
  }

  /**
   * Gets the HTML element the directive is applied on
   *
   * @returns element - The element the directive is applied to.
   */
  public get element(): T {
    return this._element;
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
    moveTo(this._context, context);
    this._context = context;
  }

  /**
   * Starts the directive, invoked by the template runtime once its inputs have been bound.
   * Invokes `onInit`, if declared, then binds the attributes, the classes and the events of the element declared by
   * `@HostAttribute` and `@HostListener`.
   *
   * @param context - The context of the element the directive is applied to: the effects created via {@link effect}
   *   and the components created via {@link createComponent} are registered on it, so they are disposed when it is cleared.
   */
  public [DIRECTIVE_CONNECT](context: _Context): void {
    // What was created before the connection waits in the staging context: it moves to the one of the element
    const staging = this._context;
    this._context = context;
    moveTo(staging, context);
    // The effects created before it starts start once its inputs are bound, before `onInit`
    if (!startInstanceCreations(this, this.constructor.name, context)) {
      // One of them removed the component it is a host directive of, or moved it, whose nested connection started it
      return;
    }

    // A handler `onInit` registers with `onLeave` marks the scope of the element, and goes once the directive stops
    startDirective(context, this);
    try {
      this.onInit?.();
    } finally {
      endDirective();
    }

    _bindHost(this, this._element, context);
  }

  /**
   * Invokes `afterRender`, if declared, once the element the directive is applied to has rendered: invoked by the
   * component on its host directives at the end of its render, and by the template runtime on the directives of a
   * template right after {@link DIRECTIVE_CONNECT}.
   */
  public [DIRECTIVE_AFTER_RENDER](): void {
    if (this.afterRender) {
      // A handler `afterRender` registers with `onLeave` marks the scope of the element, as in `onInit`
      startDirective(this._context, this);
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
   * what they did.
   */
  public [DIRECTIVE_SUSPEND](): void {
    this.onDisconnect?.();
  }

  /**
   * Resumes the directive, invoked as the component holding its element is inserted again after its suspension:
   * invokes `onConnect`, if declared, once the runtime resumed the effects created via {@link effect}.
   */
  public [DIRECTIVE_RESUME](): void {
    this.onConnect?.();
  }

  /**
   * Disconnects the directive, invoked by the template runtime when its context is destroyed,
   * before the effects created via {@link effect} are disposed by the clearing of the context.
   * Invokes `onDestroy`, if declared.
   */
  public [DIRECTIVE_DISCONNECT](): void {
    try {
      this.onDestroy?.();
    } finally {
      // Cleared by the runtime: what the directive would create from now on would never be disposed
      this._context = DISCONNECTED_CONTEXT;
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
   * removed with the DOM APIs, the effect is suspended too, and resumes with it (see `onDisconnect`).
   *
   * @param fn - The side-effectful function to run. Any Signal read inside it
   *   is tracked as a dependency.
   * @param options - Optional settings forwarded to the underlying effect.
   * @returns A function that disposes the effect ahead of the disconnection. It does nothing when the effect is
   *   already disposed: when it is called a second time, or after the disconnection.
   */
  public effect(fn: NoArgsVoidFunction, options?: EffectOptions): NoArgsVoidFunction {
    // Code resuming once the directive is disconnected: its context, cleared, would never dispose the effect
    if (this._context === DISCONNECTED_CONTEXT) {
      return disposeNothing;
    }

    /*
      Created by its constructor or a field initializer, before the runtime sets its element, or, for a host directive,
      before its component starts, by the constructor of the component: started by the connection
    */
    if (this._element === undefined || (this._exposedEvents !== undefined && (this._element as unknown as CustomElement)[STARTS_LATER]())) {
      const kept = keepInstanceEffect(this, fn, options);
      return () => releaseInstanceEffect(this._context, kept);
    }

    // The effect itself is the cleanup: no function is created only to dispose it
    const effect = _getComponentRuntime().effect(fn, options);
    addOwnCleanup(this._context, effect);

    return () => releaseCleanup(this._context, effect);
  }

  /**
   * Creates a component bound to the lifecycle of this directive and appends it to the target, binding its inputs and its
   * events, applying directives to it and appending the content to it, as a template does for the tag of the component:
   * the inputs are set before the element is mounted, so that its `onInit` reads them, the directives are applied and the
   * content appended once it is.
   *
   * The value of an input is given by a getter, run in an effect: the input follows the signals the getter reads. A group of
   * inputs or of events with a `condition` is bound only while the condition holds, as an `@if` written in the tag: as soon as
   * it doesn't, its inputs go back to their default value and its events are no longer listened to. A directive with a
   * `condition` is applied while the condition holds, and a new instance of it each time the condition holds again.
   *
   * The component is destroyed when this directive is disconnected, right after the effects created via {@link effect}, or
   * earlier by `destroy` of the returned reference. While the component holding the element is suspended, removed with
   * the DOM APIs (see `onDisconnect`), the bindings of its inputs and events are suspended too. It can be created at any
   * time: in the constructor, in a field initializer, or in `onInit`. The creation is not tracked by an effect it is called
   * in.
   *
   * @example
   * ```ts
   * public onInit(): void {
   *   this.createComponent(TooltipComponent, {
   *     target: document.body,
   *     properties: [{ text: () => this.text() }],
   *     content: [this.element.cloneNode(true)]
   *   });
   * }
   * ```
   *
   * @param component - The class of the component, decorated with `@WebComponent`.
   * @param options - The target the component is appended to, the groups of its inputs and of its events, the directives
   *   applied to it and its content. Without `target`, or without options at all, the component is appended to the element the
   *   directive is applied to, its host element.
   * @returns The element of the component, along with the function destroying it ahead of the disconnection.
   * @throws When the class is not decorated with `@WebComponent`, when an input is bound by more than one group, when a directive is not
   * a custom directive, or when it is already a host directive of the component.
   */
  public createComponent<Component extends CustomElement, const Directives extends readonly CustomDirective[] = []>(component: Constructor<Component>, options?: CreateComponentOptionsWithOptionalTarget<Component, Directives>): ComponentRef<Component> {
    if (this._context === DISCONNECTED_CONTEXT) {
      throwDestroyedOwner();
    }

    const actualOptions = Object.assign({}, options, { target: options?.target ?? this.element });
    return _getComponentRuntime().createComponent(() => this._context, component, actualOptions);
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
    if (this._exposedEvents === undefined) {
      return this._element.dispatchEvent(event);
    }

    const name = this._exposedEvents.get(event.type);
    if (!name) {
      return true;
    }

    return this._element.dispatchEvent(name === event.type ? event : new CustomEvent(name, {
      detail: event.detail,
      bubbles: event.bubbles,
      cancelable: event.cancelable,
      composed: event.composed
    }));
  }

  /**
   * Optional lifecycle hook, invoked when the context of the directive is destroyed,
   * before the effects created via {@link effect} are disposed and the components created via
   * {@link createComponent} are destroyed.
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
