import type { EventHost } from '../../types/event/event-host.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import { _isKey } from '../../utils/key-event/key-event.util';

/**
 * Calls the method a `@HostListener` decorates with an event, the web component or the custom directive declaring it as
 * `this`: a key event calls it only for its key, with exactly its modifiers (see `_isKey`).
 *
 * @param owner - The web component or the custom directive.
 * @param binding - The listener, an entry of the metadata of the class of the owner.
 * @param event - The event.
 */
export function callHostListener(owner: EventHost, binding: HostListenerBinding, event: Event): void {
  const { key } = binding;
  if (!key || _isKey(event as KeyboardEvent, key.key, key.modifiers, key.code)) {
    binding.read(owner).call(owner, event);
  }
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
    callHostListener(this._owner, this._binding, event);
  }

  /**
   * Removes the listener from the element, when the context of its owner is cleared.
   */
  public dispose(): void {
    this._element.removeEventListener(this._binding.name, this, this._binding.options);
  }
}
