import type { NoArgsFunction } from '@xaendar/types';
import { deliver, deliverFrom, liveSignal } from '../../utils/live-signal/live-signal.util';
import type { Computed } from '../types/computed.type';
import type { EventName } from '../types/event-name.type';
import type { EventOf } from '../types/event-of.type';

/**
 * Creates a read-only signal of a value the events of a target tell the changes of, as the width of the window.
 *
 * It listens only while something live reads it, a binding of a component in the page or an effect, so that it needs no
 * owner. Until then, and on the server, which never listens, each read calls `read`.
 *
 * It is for what a template does not have: the window, the document, a `WebSocket`, a `MediaQueryList`. An event of an
 * element of the template is bound there, `(scroll)="onScroll($event)"`.
 *
 * @example
 * ```ts
 * const online = fromEvent(() => window, ['online', 'offline'], () => globalThis.navigator?.onLine ?? true);
 * ```
 *
 * @template Target - The type of the target.
 * @template Type - The names of the events.
 * @template Value - The type of the value.
 * @param target - The target, or a function giving it, called when the signal starts listening: never on the server.
 * @param type - The name of the event, or several.
 * @param read - Gives the current value, untracked, at the start and after each event.
 * @returns The signal.
 */
export function fromEvent<Target extends EventTarget, Type extends EventName<Target>, Value>(target: Target | NoArgsFunction<Target>, type: Type | readonly Type[], read: NoArgsFunction<Value>): Computed<Value>;
/**
 * Creates a read-only signal of the last event of a target, `undefined` until the first one (see the first overload).
 *
 * @template Target - The type of the target.
 * @template Type - The names of the events.
 * @param target - The target, or a function giving it, called when the signal starts listening: never on the server.
 * @param type - The name of the event, or several.
 * @returns The signal.
 */
export function fromEvent<Target extends EventTarget, Type extends EventName<Target>>(target: Target | NoArgsFunction<Target>, type: Type | readonly Type[]): Computed<EventOf<Target, Type> | undefined>;
/**
 * Creates a read-only signal from the events of a target (see the overloads).
 *
 * @param target - The target, or a function giving it.
 * @param type - The name of the event, or several.
 * @param read - Gives the current value; without it the signal holds the last event.
 * @returns The signal.
 */
export function fromEvent(target: EventTarget | NoArgsFunction<EventTarget>, type: string | readonly string[], read?: NoArgsFunction<unknown>): Computed<unknown> {
  return liveSignal(node => {
    const source = typeof target === 'function' ? target() : target;
    const types = typeof type === 'string' ? [type] : type;
    const listener = (event: Event): void => {
      read ? deliverFrom(node, read) : deliver(node, event);
    };
    for (let i = 0; i < types.length; i++) {
      source.addEventListener(types[i], listener);
    }

    if (read) {
      // What changed since the last read, while nothing listened
      deliverFrom(node, read);
    }

    return () => {
      for (let i = 0; i < types.length; i++) {
        source.removeEventListener(types[i], listener);
      }
    };
  }, read);
}
