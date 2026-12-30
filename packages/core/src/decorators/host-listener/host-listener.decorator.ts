import { parseKeyEvent, type KeyEventFilter } from '@xaendar/internals';
import type { DecoratorMetadataContext } from '@xaendar/types';
import { INTERNAL_BIND_HOST_LISTENERS, INTERNAL_HOST_LISTENERS } from '../../costants';
import type { EventHost } from '../../types/event/event-host.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import type { HostListenerDecorator } from '../../types/host/host-listener-decorator.type';
import type { HostListenerEvent } from '../../types/host/host-listener-event.type';
import type { HostListenerHandler } from '../../types/host/host-listener-handler.type';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { _addHostMetadata, _bindHostListeners, _identifyMember } from '../../utils/host-bindings/host-bindings.util';

/**
 * The prefixes naming the target of a listener other than the host element: `window:resize`, `document:keydown`.
 */
const TARGETS = ['window', 'document', 'visualViewport'];

/**
 * Decorator that listens to an event with a method, which receives the event: an event of the host element of a web
 * component or of a custom directive (the element it is applied to), or, with the prefix `window:` or `document:`, an
 * event of the window or of the document. A structural directive cannot declare it, since it holds no element.
 *
 * The listener is added each time the element is connected, or the directive started, and removed when the element is
 * disconnected, or the directive destroyed. On the host element it hears the native events of the element and the
 * events dispatched on it, the outputs of the component and of its directives included, and the events that bubble up
 * to it from its content.
 *
 * A key event names the key it listens to after a dot, as in templates and in Angular: `keydown.enter`,
 * `document:keydown.escape`, `keyup.control.shift.z`, `keydown.code.keya` (see `parseKeyEvent` of `@xaendar/internals`). The
 * method is called only for that key, with exactly the modifiers named, and receives a `KeyboardEvent`.
 *
 * The type of the event the method receives follows the name: the event of `HTMLElementEventMap` for an event of the
 * host element (`MouseEvent` for `click`), of `WindowEventMap` after `window:`, of `DocumentEventMap` after `document:`,
 * and `Event` for any other name, e.g. an output, whose method may declare a narrower event, as `CustomEvent<number>`.
 * A method may declare a `CustomEvent` whatever the name, since an output may be named like a native event (`input`).
 * A method declaring an event unrelated to them, as `KeyboardEvent` for `click`, is a type error.
 *
 * @param name - The name of the event, prefixed by `window:` or `document:` to listen to the window or the document.
 * @param options - The options the listener is added with: `capture`, `once` and `passive`.
 * @returns A decorator for a method, not static.
 * @throws In development, if the name, or what follows its prefix, is empty, if it is a key event naming no key or a
 *   modifier that does not exist, and, once applied, if the method is static.
 *
 * @example
 * ```ts
 * \@HostListener('click')
 * public toggle(event: MouseEvent): void {
 *   this.checked.update(checked => !checked);
 * }
 *
 * \@HostListener('window:resize')
 * public onResize(event: UIEvent): void {
 *   …
 * }
 *
 * \@HostListener('document:keydown.escape')
 * public close(event: KeyboardEvent): void {
 *   …
 * }
 *
 * \@HostListener('document:keydown', { passive: true })
 * public onKeydown(event: KeyboardEvent): void {
 *   …
 * }
 * ```
 */
export function HostListener<const Name extends string, This extends EventHost = EventHost>(name: Name, options?: HostListenerBinding['options']): HostListenerDecorator<This, HostListenerEvent<Name>> {
  const binding = toBinding(name, options);
  return (_value: unknown, context: DecoratorMetadataContext<ClassMethodDecoratorContext<This, HostListenerHandler<HostListenerEvent<Name>> | HostListenerHandler<CustomEvent>>, WebComponentMetadata>): void => {
    if (DEV_MODE && context.static) {
      throw new Error(`@HostListener('${name}') cannot decorate the static method ${String(context.name)}`);
    }

    const member = _identifyMember(context);
    _addHostMetadata(context.metadata, INTERNAL_HOST_LISTENERS, Object.assign({ member, read: context.access.get }, binding), other => other.member === member && listensAlike(other, binding));
    context.metadata[INTERNAL_BIND_HOST_LISTENERS] = _bindHostListeners;
  };
}

/**
 * Reads what the name given to `@HostListener` listens to: the target, the event, the key of a key event and the
 * options.
 *
 * @param name - The name given to `@HostListener`.
 * @param options - The options of the listener.
 * @returns The listener, without the method reading it.
 * @throws In development, if the name, or what follows its prefix, is empty, or if it is a key event naming no key or a
 *   modifier that does not exist.
 */
function toBinding(name: string, options: HostListenerBinding['options']): Omit<HostListenerBinding, 'member' | 'read'> {
  const target = TARGETS.find(prefix => name.startsWith(`${prefix}:`));
  const event = target ? name.slice(target.length + 1) : name;
  if (DEV_MODE && !event) {
    throw new Error(`@HostListener('${name}') names no event`);
  }

  const key = DEV_MODE ? checkKeyEvent(name, event) : parseKeyEvent(event);
  let binding: Omit<HostListenerBinding, 'member' | 'read'>;
  if (!key) {
    binding = { name: event, options };
  } else if (options?.once) {
    // The browser would remove the listener at the first key event, whatever its key: it leaves at the first of its key
    const { once: _once, ...others } = options;
    binding = { name: key.event, options: others, key, keyOnce: true };
  } else {
    binding = { name: key.event, options, key };
  }

  return target ? Object.assign(binding, { target }) : binding;
}

/**
 * Reads the key of a key event in development, where a mistake in its name throws, naming the decorator.
 *
 * @param name - The name given to `@HostListener`.
 * @param event - The name of the event, without the target.
 * @returns The key, `undefined` for any other event.
 * @throws If the event is a key event naming no key or a modifier that does not exist, or twice.
 */
function checkKeyEvent(name: string, event: string): KeyEventFilter | undefined {
  try {
    return parseKeyEvent(event);
  } catch (error) {
    throw new Error(`@HostListener('${name}'): ${(error as Error).message}`, { cause: error });
  }
}

/**
 * Tells whether two listeners listen alike: the same event of the same target, filtered by the same key, with the same
 * options.
 *
 * @param listener - A listener.
 * @param other - The other one.
 * @returns `true` when they listen alike.
 */
function listensAlike(listener: Omit<HostListenerBinding, 'member' | 'read'>, other: Omit<HostListenerBinding, 'member' | 'read'>): boolean {
  const { options, key } = listener;
  return listener.name === other.name && listener.target === other.target && listener.keyOnce === other.keyOnce
    && options?.capture === other.options?.capture && options?.once === other.options?.once && options?.passive === other.options?.passive
    && key?.key === other.key?.key && key?.modifiers === other.key?.modifiers && key?.code === other.key?.code;
}
