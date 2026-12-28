import type { NoArgsFunction } from '@xaendar/types';
import { deliver, follow, liveSignal } from '../../utils/live-signal/live-signal.util';
import type { Computed } from '../types/computed.type';

/**
 * Creates a read-only signal following another one once it has not changed for a while: the text of a search, whose
 * requests wait for the end of the typing.
 *
 * It waits only while something live reads it, a binding of a component in the page, an effect or a resource, so that it
 * needs no owner. Until then, and on the server, it has the value of the source.
 *
 * @example
 * ```ts
 * readonly search = signal('');
 * readonly settled = debounced(this.search, 300);
 * ```
 *
 * @template Value - The type of the value.
 * @param source - The signal, or a function reading signals.
 * @param delay - How long the source has to stay the same, in milliseconds.
 * @returns The signal.
 */
export function debounced<Value>(source: NoArgsFunction<Value>, delay: number): Computed<Value> {
  return liveSignal(node => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = follow(source, (value, failed) => {
      clearTimeout(timer);
      timer = setTimeout(() => deliver(node, value, failed), delay);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, source);
}
