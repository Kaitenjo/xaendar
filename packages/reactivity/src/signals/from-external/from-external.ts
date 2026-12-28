import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import { deliverFrom, liveSignal } from '../../utils/live-signal/live-signal.util';
import type { Computed } from '../types/computed.type';

/**
 * Creates a read-only signal from a value living outside of the signals (a store of another library, an observer of the
 * browser), which tells when it changes.
 *
 * `subscribe` is called only while something live reads the signal, a binding of a component in the page or an effect,
 * and what it returns once nothing does, so that the signal needs no owner. Until then, and on the server, which never
 * subscribes, each read calls `read`.
 *
 * @example
 * ```ts
 * const cart = fromExternal(changed => store.subscribe(changed), () => store.getState().cart);
 * ```
 *
 * @template Value - The type of the value.
 * @param subscribe - Starts listening, calling the function it receives after each change, and returns what stops it.
 * @param read - Gives the current value, untracked: another one after a change, as an object changed in place tells no
 *   reader.
 * @returns The signal. Reading it throws the error `read` or `subscribe` threw last.
 */
export function fromExternal<Value>(subscribe: (changed: NoArgsVoidFunction) => NoArgsVoidFunction | void, read: NoArgsFunction<Value>): Computed<Value> {
  return liveSignal(node => {
    const refresh = (): void => deliverFrom(node, read);
    const stop = subscribe(refresh);
    // What changed since the last read, while nothing listened
    refresh();
    return stop;
  }, read);
}
