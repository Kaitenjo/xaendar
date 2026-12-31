import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { effect } from '../effect/effect';
import { signal } from '../signal/signal';
import { fromAsyncIterable } from './from-async-iterable';

loadSignals();

/**
 * Lets the queued microtasks run.
 */
const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

/**
 * Records what a signal gives, its errors included.
 */
function record(read: () => unknown): { values: unknown[], dispose: () => void } {
  const values: unknown[] = [];
  const dispose = effect(() => {
    try {
      values.push(read());
    } catch (error) {
      values.push(error);
    }
  });
  return { values, dispose };
}

describe('fromAsyncIterable', () => {
  it('gives each value while something reads it, then closes the iterable', async () => {
    const closed = vi.fn();
    const controllers: ReadableStreamDefaultController<number>[] = [];
    const source = vi.fn(() => new ReadableStream<number>({ start: controller => void controllers.push(controller), cancel: closed }));
    const value = fromAsyncIterable(source, { initial: 0 });
    expect(value()).toBe(0);
    expect(source).not.toHaveBeenCalled();

    const { values, dispose } = record(value);
    await settled();
    controllers[0].enqueue(1);
    await settled();
    controllers[0].enqueue(2);
    await settled();
    expect(values).toEqual([0, 1, 2]);
    expect(closed).not.toHaveBeenCalled();

    // Without waiting for the next piece
    dispose();
    await settled();
    expect(closed).toHaveBeenCalledOnce();
    expect(value()).toBe(2);
  });

  it('keeps its last value when it is read again and its function gives the same stream, closed meanwhile', async () => {
    const stream = new ReadableStream<number>({ start: controller => controller.enqueue(1) });
    const value = fromAsyncIterable(() => stream);
    const first = record(value);
    await settled();
    first.dispose();
    await settled();
    expect(stream.locked).toBe(false);

    const second = record(value);
    await settled();
    expect(second.values).toEqual([1]);
    second.dispose();
  });

  it('reads a stream to its end, and gives its error, where the streams have no async iterator', async () => {
    const error = new Error('offline');
    const failing = signal(false);
    const { values, dispose } = record(fromAsyncIterable(() => {
      const stream = new ReadableStream<number>({
        start(controller): void {
          controller.enqueue(1);
          if (!failing()) {
            controller.close();
          }
        },
        pull: controller => controller.error(error)
      });
      return Object.defineProperty(stream, Symbol.asyncIterator, { value: undefined });
    }));
    await settled();
    expect(values).toEqual([undefined, 1]);

    failing.set(true);
    await settled();
    expect(values.at(-1)).toBe(error);
    dispose();
  });

  it('starts another iteration when a signal its function reads changes, the previous one aborted', async () => {
    const symbol = signal('a');
    const signals: AbortSignal[] = [];
    const { values, dispose } = record(fromAsyncIterable(({ abortSignal }) => {
      const name = symbol();
      signals.push(abortSignal);
      return name === '' ? undefined : (async function* () {
        yield `${name}1`;
        await settled();
        yield `${name}2`;
      })();
    }));
    await settled();
    symbol.set('b');
    await settled();
    await settled();
    await settled();
    symbol.set('');
    await settled();
    expect(values).toEqual([undefined, 'a1', undefined, 'b1', 'b2', undefined]);
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, true, false]);
    dispose();
  });

  it('follows the signals an async generator given as its function reads before its first value, none it reads later', async () => {
    const symbol = signal('a');
    const currency = signal('EUR');
    const source = vi.fn(async function* () {
      yield symbol();
      yield currency();
    });
    const { values, dispose } = record(fromAsyncIterable(source));
    await settled();
    symbol.set('b');
    await settled();
    currency.set('USD');
    await settled();
    expect(source).toHaveBeenCalledTimes(2);
    expect(values).toEqual([undefined, 'a', 'EUR', undefined, 'b', 'EUR']);
    dispose();
  });

  it('goes back to its initial value, the error forgotten, until another iterable gives its own', async () => {
    const error = new Error('not listed');
    const symbol = signal('a');
    const { values, dispose } = record(fromAsyncIterable(() => symbol() === '' ? undefined : (async function* () {
      if (symbol() === 'a') {
        throw error;
      }

      await settled();
      yield 1;
    })(), { initial: 0 }));
    await settled();
    symbol.set('b');
    await settled();
    expect(values).toEqual([0, error, 0]);
    await settled();
    symbol.set('');
    await settled();
    expect(values).toEqual([0, error, 0, 1, 0]);
    dispose();
  });

  it('throws the error of the iteration, never the one of an iteration that is over', async () => {
    const error = new Error('offline');
    const { values, dispose } = record(fromAsyncIterable(async function* () {
      yield 1;
      throw error;
    }));
    await settled();
    expect(values).toEqual([undefined, 1, error]);
    dispose();
    await settled();

    const refusal = vi.fn(() => Promise.reject(new Error('already closed')));
    const aborted = record(fromAsyncIterable(({ abortSignal }) => ({
      [Symbol.asyncIterator]: () => ({
        next: () => new Promise<IteratorResult<number>>((_resolve, reject) => abortSignal.addEventListener('abort', () => reject(abortSignal.reason))),
        return: refusal
      })
    })));
    await settled();
    aborted.dispose();
    await settled();
    expect(refusal).toHaveBeenCalledOnce();
    expect(aborted.values).toEqual([undefined]);
  });

  it('accepts an iterator without `return`', async () => {
    let calls = 0;
    const { values, dispose } = record(fromAsyncIterable(() => ({
      [Symbol.asyncIterator]: () => ({ next: () => calls++ ? new Promise<IteratorResult<number>>(() => {}) : Promise.resolve({ done: false, value: 1 }) })
    })));
    await settled();
    dispose();
    await settled();
    expect(values).toEqual([undefined, 1]);
  });
});
