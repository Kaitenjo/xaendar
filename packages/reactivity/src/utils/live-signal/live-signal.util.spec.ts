import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { computed } from '../../signals/computed/computed';
import { effect } from '../../signals/effect/effect';
import { NODE } from '../../signals/node/node.symbol';
import { signal } from '../../signals/signal/signal';
import type { LiveNode } from '../../types/live-node.type';
import { connect, deliver, follow, liveSignal } from './live-signal.util';

loadSignals();

/**
 * Lets the queued microtasks run: a signal starting, then the effects its first value tells.
 */
const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

describe('liveSignal', () => {
  it('follows its values only while something live reads it', async () => {
    const stop = vi.fn();
    const start = vi.fn(() => stop);
    const value = liveSignal<number>(start, undefined, 1);

    expect(value()).toBe(1);
    expect(value.get()).toBe(1);
    await settled();
    expect(start).not.toHaveBeenCalled();

    const dispose = effect(() => void value());
    const other = effect(() => void computed(value)());
    expect(start).not.toHaveBeenCalled();
    await settled();
    expect(start).toHaveBeenCalledOnce();

    dispose();
    await settled();
    expect(stop).not.toHaveBeenCalled();
    other();
    await settled();
    expect(stop).toHaveBeenCalledOnce();

    effect(() => void value())();
    await settled();
    expect(start).toHaveBeenCalledOnce();
  });

  it('goes on when it is read again before the microtask', async () => {
    const stop = vi.fn();
    const start = vi.fn(() => stop);
    const value = liveSignal(start);
    const dispose = effect(() => void value());
    await settled();
    dispose();
    const next = effect(() => void value());
    await settled();

    expect(start).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled();
    next();
  });

  it('tells its readers of a value only once it changed, and of none once it stopped', async () => {
    let node!: LiveNode;
    const value = liveSignal<number>(live => { node = live; }, undefined, 1);
    const read = vi.fn();
    const dispose = effect(() => read(value()));
    await settled();

    expect(deliver(node, 1)).toBe(false);
    expect(deliver(node, 2)).toBe(true);
    await settled();
    expect(read.mock.calls).toEqual([[1], [2]]);

    dispose();
    await settled();
    expect(deliver(node, 3)).toBe(false);
    expect(value()).toBe(2);
  });

  it('reads `idle`, untracked, while it follows nothing', async () => {
    const outside = signal(1);
    const value = liveSignal(() => undefined, outside);
    expect(value()).toBe(1);
    outside.set(2);
    expect(value()).toBe(2);

    const read = vi.fn();
    const dispose = effect(() => read(value()));
    await settled();
    outside.set(3);
    await settled();
    expect(read.mock.calls).toEqual([[2]]);
    expect(value()).toBe(2);
    dispose();
    await settled();
    expect(value()).toBe(3);
  });

  it('throws the error of what it follows, until the next value or until it stops', async () => {
    let node!: LiveNode;
    const error = new Error('lost');
    const value = liveSignal<number>(live => { node = live; }, undefined, 1);
    const read = vi.fn();
    const dispose = effect(() => {
      try {
        read(value());
      } catch (thrown) {
        read(thrown);
      }
    });
    await settled();

    expect(deliver(node, error, true)).toBe(true);
    expect(deliver(node, error, true)).toBe(false);
    await settled();
    expect(deliver(node, 1)).toBe(true);
    await settled();
    expect(read.mock.calls).toEqual([[1], [error], [1]]);

    deliver(node, error, true);
    expect(() => value()).toThrow(error);
    dispose();
    await settled();
    expect(value()).toBe(1);
  });

  it('holds the error thrown at its start', async () => {
    const error = new Error('refused');
    const value = liveSignal(() => { throw error; });
    const errors: unknown[] = [];
    const dispose = effect(() => {
      try {
        value();
      } catch (thrown) {
        errors.push(thrown);
      }
    });
    await settled();
    expect(errors).toEqual([error]);
    dispose();
  });

  it('gives its node when called with its key, its value with any other argument', () => {
    const value = liveSignal(() => undefined, () => 1) as unknown as (key: unknown) => unknown;
    expect(value(NODE)).toBeInstanceOf(Signal.State);
    expect([0].map(value)).toEqual([1]);
  });
});

describe('follow', () => {
  it('tells the first value, then each other one, an error included, with the effect alone reading the signals', async () => {
    const error = new Error('negative');
    const count = signal<number | undefined>(undefined);
    const next = vi.fn();
    const stop = follow(() => {
      const value = count();
      if (value !== undefined && value < 0) {
        throw error;
      }

      return value === undefined ? undefined : value % 10;
    }, next);
    const sinks = Signal.subtle.introspectSinks((count as unknown as (key: typeof NODE) => Signal.State<number>)(NODE));
    expect(sinks.map(sink => 'dispose' in sink)).toEqual([true]);

    for (const value of [1, 11, -1, -2, 2]) {
      count.set(value);
      await settled();
    }

    expect(next.mock.calls).toEqual([[undefined, false], [1, false], [error, true], [2, false]]);
    stop();
  });
});

describe('connect', () => {
  it('keeps an effect only for what reads a signal as it opens', () => {
    const watch = vi.spyOn(Signal.subtle.Watcher.prototype, 'watch');
    const room = signal('news');
    const open = vi.fn();
    const close = connect(undefined, open)({} as LiveNode);
    expect(open).toHaveBeenCalledOnce();
    expect(watch).not.toHaveBeenCalled();
    close();
    expect(open.mock.calls[0][1].aborted).toBe(true);

    const other = connect(undefined, () => void room())({} as LiveNode);
    expect(watch).toHaveBeenCalledOnce();
    other();
    watch.mockRestore();
  });

  it('closes what it opened when the unwatched callback of a signal it read to open it throws', () => {
    const room = signal('news', { unwatched: () => { throw new Error('closing'); } });
    let opened: AbortSignal | undefined;
    const close = connect(undefined, (_node, abortSignal) => {
      room();
      opened = abortSignal;
    })({} as LiveNode);

    expect(close).toThrow('closing');

    expect(opened!.aborted).toBe(true);
  });
});
