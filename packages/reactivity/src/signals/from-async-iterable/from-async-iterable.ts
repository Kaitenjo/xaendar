import type { LiveNode } from '../../types/live-node.type';
import { connect, deliver, liveSignal } from '../../utils/live-signal/live-signal.util';
import type { Computed } from '../types/computed.type';
import type { IterableContext } from '../types/iterable-context.type';
import type { SourceOptions } from '../types/source-options.type';

/**
 * Creates a read-only signal of the last value of an asynchronous iterable: an async generator, a `ReadableStream`, the
 * events a server sends.
 *
 * It iterates only while something live reads it, a binding of a component in the page or an effect: `source` is called
 * then, and again whenever a signal it reads changes, the previous iteration stopped and the signal back to its initial
 * value. Once nothing reads the signal the iteration stops, the last value kept: it needs no owner, and never iterates on
 * the server.
 *
 * As in any function, what is read after an `await` is not followed: an async generator given as the `source` follows the
 * signals it reads before its first `await` or `yield`.
 *
 * @example
 * ```ts
 * const price = fromAsyncIterable(({ abortSignal }) => prices(symbol(), abortSignal), { initial: 0 });
 * ```
 *
 * @template Value - The type of the values.
 * @template Initial - The type of the value until the first one.
 * @param source - Gives a new iterable, `undefined` for none, and receives the `AbortSignal` telling that its iteration
 *   is over.
 * @param options - The value until the first one of each iterable, `undefined` by default.
 * @returns The signal. Reading it throws the error of the iteration, until another one starts.
 */
export function fromAsyncIterable<Value, Initial = undefined>(source: (context: IterableContext) => AsyncIterable<Value> | undefined, options?: SourceOptions<Initial>): Computed<Value | Initial> {
  const initial = options?.initial as Initial;
  return liveSignal<Value | Initial>(connect(initial, (node, abortSignal) => {
    const iterable = source({ abortSignal });
    if (iterable) {
      // Tracked: the body of an async generator runs at its first `next()`, not when `source` is called
      void iterate(node, iterable, abortSignal);
    }
  }), undefined, initial);
}

/**
 * Gives a signal the values of an iterable.
 *
 * @param node - The node of the signal.
 * @param iterable - The iterable.
 * @param abortSignal - Stops the iteration once aborted.
 */
async function iterate(node: LiveNode, iterable: AsyncIterable<unknown>, abortSignal: AbortSignal): Promise<void> {
  try {
    const iterator = 'getReader' in iterable ? readStream(iterable as ReadableStream<unknown>) : iterable[Symbol.asyncIterator]();
    // Not a `for await`, which would close the iterator only at its next value
    abortSignal.addEventListener('abort', () => void close(iterator));
    for (let next = await iterator.next(); !next.done && !abortSignal.aborted; next = await iterator.next()) {
      deliver(node, next.value);
    }
  } catch (error) {
    if (!abortSignal.aborted) {
      deliver(node, error, true);
    }
  }
}

/**
 * Iterates a stream through its reader. The async iterator of the streams is not used: closed, it cancels the stream only
 * once the piece it waits for comes, never for a quiet one, and Safari has it from version 27 only.
 *
 * @param stream - The stream.
 * @returns The iterator, whose `return` cancels the stream and releases it at once.
 */
function readStream(stream: ReadableStream<unknown>): AsyncIterator<unknown> {
  const reader = stream.getReader();
  return {
    next: () => reader.read() as Promise<IteratorResult<unknown>>,
    return: async () => {
      const cancelled = reader.cancel();
      // Without waiting: a function giving the same stream again finds it closed, not locked
      reader.releaseLock();
      return { done: true, value: await cancelled };
    }
  };
}

/**
 * Closes an iterator nothing reads any more, whose errors concern nobody.
 *
 * @param iterator - The iterator.
 */
async function close(iterator: AsyncIterator<unknown>): Promise<void> {
  try {
    await iterator.return?.();
  } catch {
    // The iteration is over
  }
}
