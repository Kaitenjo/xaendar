import type { NoArgsFunction } from '@xaendar/types';
import { deliver, follow, liveSignal } from '../../utils/live-signal/live-signal.util';
import type { Computed } from '../types/computed.type';

/**
 * Creates a read-only signal following another one at most once in a while: the first change at once, then the last one
 * of each interval. For what changes all the time (the position of the scroll, a pointer) and costs to follow.
 *
 * It follows the source only while something live reads it, a binding of a component in the page or an effect, so that it
 * needs no owner. Until then, and on the server, it has the value of the source.
 *
 * @example
 * ```ts
 * const position = throttled(pointer, 100);
 * ```
 *
 * @template Value - The type of the value.
 * @param source - The signal, or a function reading signals.
 * @param interval - The least time between two changes, in milliseconds.
 * @returns The signal.
 */
export function throttled<Value>(source: NoArgsFunction<Value>, interval: number): Computed<Value> {
  return liveSignal(node => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: readonly [value: unknown, failed: boolean] | undefined;
    const tell = (value: unknown, failed: boolean): void => {
      if (deliver(node, value, failed)) {
        timer = setTimeout(() => {
          timer = undefined;
          const waiting = last;
          last = undefined;
          if (waiting) {
            tell(...waiting);
          }
        }, interval);
      }
    };
    const stop = follow(source, (value, failed) => {
      timer === undefined ? tell(value, failed) : last = [value, failed];
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, source);
}
