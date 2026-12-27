import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import type { LiveNode } from '../../types/live-node.type';
import { connect, deliver, liveSignal } from '../../utils/live-signal/live-signal.util';
import type { Computed } from '../types/computed.type';
import type { ObservableLike } from '../types/observable-like.type';
import type { ObservedValue } from '../types/observed-value.type';
import type { SourceOptions } from '../types/source-options.type';
import { untracked } from '../untracked';

/**
 * Creates a read-only signal of the last value of an observable: one of RxJS, or of any library whose observables have a
 * `subscribe`, or one of the browser.
 *
 * It subscribes only while something live reads it, a binding of a component in the page or an effect, and unsubscribes
 * once nothing does, keeping the last value: it needs no owner, and never subscribes on the server. A function reading
 * signals gives another observable whenever one of them changes, the signal back to its initial value until the new one gives
 * its first.
 *
 * @example
 * ```ts
 * const messages = fromObservable(() => chat.messagesOf(room()), { initial: [] });
 * ```
 *
 * @template Source - The type of the observable.
 * @template Initial - The type of the value until the first one.
 * @param source - The observable, or a function giving it, `undefined` for none.
 * @param options - The value until the first one of each observable, `undefined` by default.
 * @returns The signal. Reading it throws the error of the observable, until it is subscribed again or another one is.
 */
export function fromObservable<Source extends ObservableLike, Initial = undefined>(source: Source | NoArgsFunction<Source | undefined>, options?: SourceOptions<Initial>): Computed<ObservedValue<Source> | Initial> {
  const initial = options?.initial as Initial;
  return liveSignal<ObservedValue<Source> | Initial>(connect(initial, (node, abortSignal) => {
    const observable = typeof source === 'function' ? source() : source;
    if (observable) {
      untracked(() => subscribe(node, observable, abortSignal));
    }
  }), undefined, initial);
}

/**
 * Subscribes a signal to an observable.
 *
 * @param node - The node of the signal.
 * @param observable - The observable.
 * @param abortSignal - Unsubscribes it once aborted.
 */
function subscribe(node: LiveNode, observable: ObservableLike, abortSignal: AbortSignal): void {
  // Told apart by the signal: an observable may still give values once unsubscribed
  const subscription = observable.subscribe({
    next: (value: unknown) => abortSignal.aborted || deliver(node, value),
    error: (error: unknown) => abortSignal.aborted || deliver(node, error, true)
  }, { signal: abortSignal }) as NoArgsVoidFunction | { unsubscribe(): void } | undefined;
  if (subscription) {
    abortSignal.addEventListener('abort', () => typeof subscription === 'function' ? subscription() : subscription.unsubscribe());
  }
}
