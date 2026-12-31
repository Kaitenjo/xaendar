import { membersOf } from '@xaendar/internals/dom';
import { untracked } from '@xaendar/reactivity';
import type { EventHost } from '../../types/event/event-host.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';

/**
 * Tells whether a `@HostListener` handles an event: a key event only for its key, with exactly its modifiers, told
 * by the function the decorator kept next to the key.
 *
 * @param binding - The listener, an entry of the metadata of the class of its owner.
 * @param event - The event.
 * @returns `true` when the method it decorates is to be called.
 */
export function handlesHostEvent(binding: HostListenerBinding, event: Event): boolean {
  const { key } = binding;
  return !key || binding.isKey!(key, event);
}

/**
 * Calls the method a `@HostListener` decorates with an event it handles (see {@link handlesHostEvent}), the web
 * component or the custom directive declaring it as `this`. It runs untracked, as the handlers of the templates do (see
 * `TemplateListener`).
 *
 * @param owner - The web component or the custom directive.
 * @param binding - The listener, an entry of the metadata of the class of the owner.
 * @param event - The event.
 */
export function callHostListener(owner: EventHost, binding: HostListenerBinding, event: Event): void {
  const method = binding.read(owner);
  Signal.subtle.currentComputed() ? untracked(() => method.call(owner, event)) : method.call(owner, event);
}

/**
 * A `@HostListener` of a web component or of a custom directive listening to its host element: the object the element
 * listens with, calling the method the decorator decorates, and removing itself when the context of the owner is
 * cleared.
 *
 * N.B. Deliberate, to save memory: one object per listener, whose methods live on the prototype, registered both with
 * `addEventListener`, as an object handling the events (`handleEvent`), and in the context, as a cleanup disposed with
 * `dispose()`, as the listeners of the templates are (see `TemplateListener`), instead of an arrow calling the method
 * plus one removing it, which cost every listener of every instance two functions and two contexts. Do not turn it back
 * into functions.
 */
export class HostListenerRun {
  /**
   * Creates the listener, which the element is then given (`addEventListener(binding.name, listener, binding.options)`).
   *
   * @param _owner - The web component or the custom directive declaring the listener.
   * @param _element - The host element listened to.
   * @param _binding - The listener, an entry of the metadata of the class of the owner.
   */
  constructor(
    private readonly _owner: EventHost,
    private readonly _element: Element,
    private readonly _binding: HostListenerBinding
  ) { }

  /**
   * Handles an event, calling the method of the owner.
   *
   * @param event - The event.
   */
  public handleEvent(event: Event): void {
    const binding = this._binding;
    if (handlesHostEvent(binding, event)) {
      // A key event declaring `once` leaves at the first event of its key, before the method runs, as the browser does
      if (binding.keyOnce) {
        this.dispose();
      }

      callHostListener(this._owner, binding, event);
    }
  }

  /**
   * Removes the listener from the element, when the context of its owner is cleared.
   */
  public dispose(): void {
    membersOf(this._element).removeEventListener(this._binding.name, this, this._binding.options);
  }
}
