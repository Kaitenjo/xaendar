import type { NoArgsVoidFunction } from '@xaendar/types';
import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { effect } from '../effect/effect';
import { NODE } from '../node/node.symbol';
import { signal } from '../signal/signal';
import type { EffectOptions } from '../types/effect-options.type';
import { watch } from './watch';

loadSignals();

/**
 * Lets the queued microtasks run.
 */
const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

describe('watch', () => {
  it('calls the callback with the new and the previous value, tracking the source alone', async () => {
    const id = signal(1);
    const page = signal('home');
    const seen: unknown[] = [];
    const stop = watch(id, (value, previous) => void seen.push([value, previous, page()]), { owner: null });
    expect(seen).toEqual([]);

    id.set(2);
    await settled();
    page.set('cart');
    await settled();
    id.set(3);
    id.set(4);
    await settled();
    expect(seen).toEqual([[2, 1, 'home'], [4, 2, 'cart']]);

    stop();
    id.set(5);
    await settled();
    expect(seen).toHaveLength(2);
  });

  it('asks for its owner, `null` being written on purpose', () => {
    // @ts-expect-error the options hold the owner
    expect(() => watch(signal(1), vi.fn())).toThrow(TypeError);
    // @ts-expect-error `{}` forgets the owner
    watch(signal(1), vi.fn(), {})();
    // @ts-expect-error for several sources too
    watch([signal(1), signal('a')], vi.fn(), { immediate: true })();
    watch([signal(1), signal('a')], vi.fn(), { owner: null })();
  });

  it('runs with the first value when asked, the previous one undefined', () => {
    const callback = vi.fn();
    watch(signal(1), callback, { owner: null, immediate: true })();
    expect(callback.mock.calls).toEqual([[1, undefined, expect.any(Function)]]);
  });

  it('does not run for a value equal to the previous one', async () => {
    const size = signal({ width: 1 });
    const seen: number[] = [];
    const stop = watch(size, ({ width }, previous) => void seen.push(width, previous.width), { owner: null, equals: (previous, value) => value.width === previous.width });
    size.set({ width: 1 });
    await settled();
    size.set({ width: 2 });
    await settled();
    expect(seen).toEqual([2, 1]);
    stop();
  });

  it('gives equals the previous value first, as a signal does', async () => {
    const count = signal(1);
    const equals = vi.fn(() => false);
    const stop = watch(count, vi.fn(), { owner: null, equals });
    count.set(2);
    await settled();
    expect(equals.mock.calls).toEqual([[1, 2]]);
    stop();
  });

  it('is called again for the same value set again after its callback wrote another one, not for its own write', async () => {
    const quantity = signal(1);
    const seen: unknown[] = [];
    const stop = watch(quantity, (value, previous) => {
      seen.push([value, previous]);
      if (value > 10) {
        quantity.set(10);
      }
    }, { owner: null });

    for (const value of [15, 15, 12]) {
      quantity.set(value);
      await settled();
      expect(quantity()).toBe(10);
    }

    expect(seen).toEqual([[15, 1], [15, 10], [12, 10]]);
    stop();
  });

  it('follows the signals its source reads once its callback wrote it', async () => {
    const own = signal(false);
    const shared = signal(1);
    const typed = signal(1);
    const seen: unknown[] = [];
    const stop = watch(() => own() ? typed() : shared(), (value, previous) => {
      seen.push([value, previous]);
      own.set(true);
    }, { owner: null });

    shared.set(2);
    await settled();
    typed.set(3);
    await settled();

    expect(seen).toEqual([[2, 1], [3, 1]]);
    stop();
  });

  it('starts anew, with no previous value, once its callback destroyed its owner', async () => {
    const id = signal(1);
    const seen: unknown[] = [];
    let run: NoArgsVoidFunction | undefined;
    let dispose: NoArgsVoidFunction = () => undefined;
    const owner = {
      effect: (callback: NoArgsVoidFunction, options?: EffectOptions) => {
        run = callback;
        dispose = () => options?.onCleanup?.();
        callback();
        return dispose;
      }
    };
    watch(id, (value, previous) => {
      seen.push([value, previous]);
      if (value === 2) {
        dispose();
      }
    }, { immediate: true, owner });
    id.set(2);
    run?.();
    id.set(3);
    run?.();

    expect(seen).toEqual([[1, undefined], [2, 1], [3, undefined]]);
  });

  it('watches several sources together', async () => {
    const first = signal(1);
    const second = signal('a');
    const callback = vi.fn();
    const stop = watch([first, () => second().toUpperCase()], callback, { owner: null });
    first.set(2);
    second.set('b');
    await settled();
    second.set('B');
    await settled();
    expect(callback.mock.calls).toEqual([[[2, 'B'], [1, 'A'], expect.any(Function)]]);
    stop();
  });

  it('cleans up before the next run and once stopped, at once when the run is over', async () => {
    const id = signal(1);
    const log: string[] = [];
    const late: Array<(cleanup: NoArgsVoidFunction) => void> = [];
    const stop = watch(id, (value, _previous, onCleanup) => {
      log.push(`run ${value}`);
      onCleanup(() => void log.push(`first of ${value}`));
      onCleanup(() => void log.push(`second of ${value}`));
      late.push(onCleanup);
    }, { owner: null, immediate: true });
    id.set(2);
    await settled();
    late[0](() => void log.push('late'));
    stop();
    late[1](() => void log.push('stopped'));
    expect(log).toEqual(['run 1', 'first of 1', 'second of 1', 'run 2', 'late', 'first of 2', 'second of 2', 'stopped']);
  });

  it('calls every cleanup and the callback when a cleanup throws, its error reported in a microtask', async () => {
    const errors: unknown[] = [];
    const tasks = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => void Promise.resolve().then(task).catch(error => errors.push(error)));
    const id = signal(1);
    const log: string[] = [];
    const error = new Error('closed already');
    const stop = watch(id, (value, _previous, onCleanup) => {
      log.push(`run ${value}`);
      onCleanup(() => { throw error; });
      onCleanup(() => void log.push(`closed ${value}`));
    }, { owner: null, immediate: true });
    id.set(2);
    await settled();
    stop();
    await settled();
    tasks.mockRestore();
    expect(log).toEqual(['run 1', 'closed 1', 'run 2', 'closed 2']);
    expect(errors).toEqual([error, error]);
  });

  it('does not call the callback once a cleanup stopped it', async () => {
    const id = signal(1);
    const callback = vi.fn((_value: number, _previous: number | undefined, onCleanup: (cleanup: NoArgsVoidFunction) => void) => onCleanup(() => stop()));
    const stop = watch(id, callback, { owner: null, immediate: true });
    id.set(2);
    await settled();
    expect(callback).toHaveBeenCalledOnce();
  });

  it('calls the cleanups given by a first call that throws, not the ones of a later one until the next call', async () => {
    const id = signal(1);
    const cleanup = vi.fn();
    const failing = (value: number, _previous: number | undefined, onCleanup: (cleanup: NoArgsVoidFunction) => void): void => {
      onCleanup(cleanup);
      if (value !== 2) {
        throw new Error(`no ${value}`);
      }
    };
    expect(() => watch(id, failing, { owner: null, immediate: true })).toThrow('no 1');
    expect(cleanup).toHaveBeenCalledOnce();
    expect(Signal.subtle.hasSinks((id as unknown as (key: typeof NODE) => Signal.State<number>)(NODE))).toBe(false);

    id.set(2);
    const stop = watch(id, failing, { owner: null, immediate: true });
    const reported: unknown[] = [];
    const tasks = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => void Promise.resolve().then(task).catch(error => reported.push(error)));
    id.set(3);
    await settled();
    tasks.mockRestore();
    expect(reported).toEqual([new Error('no 3')]);
    expect(cleanup).toHaveBeenCalledTimes(2);
    stop();
    expect(cleanup).toHaveBeenCalledTimes(3);
  });

  it('calls the cleanups given by a first call that leaves the source throwing', () => {
    const id = signal(1);
    const cleanup = vi.fn();
    const source = (): number => {
      if (id() === 2) {
        throw new Error('no 2');
      }

      return id();
    };
    expect(() => watch(source, (_value, _previous, onCleanup) => {
      onCleanup(cleanup);
      id.set(2);
    }, { owner: null, immediate: true })).toThrow('no 2');
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it('runs as an effect of its owner, anew when the owner starts it again', async () => {
    const id = signal(1);
    const callback = vi.fn();
    let start!: () => NoArgsVoidFunction;
    const stop = vi.fn();
    const owner = {
      effect(fn: NoArgsVoidFunction, options?: EffectOptions): NoArgsVoidFunction {
        start = () => effect(fn, options);
        return stop;
      }
    };
    expect(watch(id, callback, { owner, immediate: true })).toBe(stop);
    expect(callback).not.toHaveBeenCalled();

    start()();
    start()();
    expect(callback.mock.calls.map(([value, previous]) => [value, previous])).toEqual([[1, undefined], [1, undefined]]);
  });
});
