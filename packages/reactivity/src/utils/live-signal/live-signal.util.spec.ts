import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { computed } from '../../signals/computed/computed';
import { effect } from '../../signals/effect/effect';
import { NODE } from '../../signals/node/node.symbol';
import { signal } from '../../signals/signal/signal';
import { createEffect } from '../../models/effect/effect';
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

  it('tells the computed signals and the effects that read it of a value read since, while it follows nothing', async () => {
    let outside = 1;
    const value = liveSignal(node => void deliver(node, outside), () => outside);
    const double = computed(() => value() * 2);
    const read = vi.fn();
    const running = createEffect(() => read(value()));
    await settled();
    running.suspend();
    await settled();
    expect(double()).toBe(2);

    outside = 2;
    expect(value()).toBe(2);
    expect(double()).toBe(4);
    running.resume();
    await settled();
    expect(read.mock.calls).toEqual([[1], [2]]);
    running.dispose();
  });

  it('is followed by a reader catching the error of the value it has while it follows nothing', async () => {
    const elements: { width: number }[] = [];
    const value = liveSignal(node => void deliver(node, elements[0].width), () => elements[0].width);
    const outcome = computed(() => {
      try {
        return value();
      } catch {
        return 'not there';
      }
    });
    const read = vi.fn();
    const dispose = effect(() => read(outcome()));
    elements.push({ width: 2 });
    await settled();
    expect(read.mock.calls).toEqual([['not there'], [2]]);
    dispose();
  });

  it('tells its readers of a change made between the first of them and its start', async () => {
    let outside = 1;
    const value = liveSignal(node => void deliver(node, outside), () => outside);
    const first = vi.fn();
    const second = vi.fn();
    const disposers = [effect(() => first(value()))];
    outside = 2;
    disposers.push(effect(() => second(value())));
    await settled();

    expect(first.mock.calls).toEqual([[1], [2]]);
    expect(second).toHaveBeenLastCalledWith(2);
    disposers.forEach(dispose => dispose());
  });

  it('tells all its readers of the first value followed when one of them read another since, even if it is the one kept', async () => {
    let outside = 1;
    const value = liveSignal(node => void deliver(node, outside), () => outside);
    const first = vi.fn();
    const second = vi.fn();
    const running = createEffect(() => first(value()));
    outside = 2;
    const dispose = effect(() => second(value()));
    outside = 1;
    await settled();
    expect(first).toHaveBeenLastCalledWith(1);
    expect(second.mock.calls).toEqual([[2], [1]]);

    // As a component removed and inserted again
    dispose();
    running.suspend();
    await settled();
    outside = 2;
    expect(value()).toBe(2);
    outside = 3;
    running.resume();
    outside = 2;
    await settled();
    expect(first.mock.calls.slice(-2)).toEqual([[3], [2]]);
    running.dispose();
  });

  it('tells what read a value while it was starting of the one it has since, when it stops before it is given any', async () => {
    let outside = 1;
    const value = liveSignal(() => undefined, () => outside);
    const read = vi.fn();
    const first = effect(() => void value());
    outside = 2;
    const running = createEffect(() => read(value()));
    first();
    running.suspend();
    await settled();
    outside = 1;
    expect(value()).toBe(1);
    running.resume();
    await settled();
    expect(read.mock.calls).toEqual([[2], [1]]);
    running.dispose();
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

  it('tells what caught its error once it stops, the value it had before being the next one too', async () => {
    let node!: LiveNode;
    const value = liveSignal<number>(live => { node = live; }, undefined, 1);
    const outcome = computed(() => {
      try {
        return value();
      } catch (thrown) {
        return thrown;
      }
    });
    const read = vi.fn();
    const running = createEffect(() => read(outcome()));
    await settled();
    const error = new Error('lost');
    deliver(node, error, true);
    await settled();
    running.suspend();
    await settled();
    expect(outcome()).toBe(1);

    running.resume();
    await settled();
    expect(deliver(node, 1)).toBe(false);
    expect(read.mock.calls).toEqual([[1], [error], [1]]);
    running.dispose();
  });

  it.each([
    ['before it is followed', false],
    ['since the first of its readers', true]
  ])('tells what caught the error of `idle` of the next value, even if it is the one kept: thrown %s', async (_when, wanted) => {
    let missing = false;
    const current = (): number => {
      if (missing) {
        throw new Error('not there');
      }

      return 1;
    };
    const value = liveSignal(node => void deliver(node, current()), current);
    expect(value()).toBe(1);
    const other = wanted ? effect(() => void value()) : undefined;
    missing = true;
    const read = vi.fn();
    const dispose = effect(() => {
      try {
        read(value());
      } catch (error) {
        read((error as Error).message);
      }
    });
    missing = false;
    await settled();
    expect(read.mock.calls).toEqual([['not there'], [1]]);
    dispose();
    other?.();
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

  it('starts from its initial value when what it read, directly or through a computed signal, changed while nothing followed it', async () => {
    let word = 'a';
    let failing = false;
    const query = liveSignal(() => undefined, () => {
      if (failing) {
        throw new Error('no query');
      }

      return word;
    });
    const trimmed = computed(() => query().trim());
    // Without `idle`, it keeps its last value
    const page = liveSignal<number>(() => undefined, undefined, 1);
    const open = (read: () => string) => (node: LiveNode): void => {
      if (read() === 'a' && page() === 1) {
        deliver(node, 'results of a');
      }
    };
    for (const [read, change] of [[query, () => word = 'b'], [trimmed, () => word = 'b'], [query, () => failing = true]] as const) {
      word = 'a';
      failing = false;
      const results = liveSignal(connect('', open(read)), undefined, '');
      const follows = async (): Promise<string> => {
        const dispose = effect(() => {
          try {
            results();
          } catch {
            // The error of the query
          }
        });
        await settled();
        let value: string;
        try {
          value = results();
        } catch (error) {
          value = (error as Error).message;
        }
        dispose();
        await settled();
        return value;
      };
      expect(await follows()).toBe('results of a');
      expect(await follows()).toBe('results of a');
      change();
      expect(await follows()).toBe(failing ? 'no query' : '');
    }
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
