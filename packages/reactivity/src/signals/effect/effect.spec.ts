import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { createEffect } from '../../models/effect/effect';
import type { _ReactivityHost } from '../../types/reactivity-host.type';
import { setReactivityHost } from '../../utils/reactivity-host/reactivity-host.util';
import { computed } from '../computed/computed';
import { signal } from '../signal/signal';
import { writableComputed } from '../writable-computed/writable-computed';
import { effect } from './effect';

loadSignals();

/**
 * Helper: flushes the microtask queue so that scheduled effect
 * re-runs are executed synchronously within the test.
 */
const flushMicrotasks = () => new Promise<void>(resolve => queueMicrotask(resolve));

describe('effect', () => {

  describe('initial execution', () => {
    it('runs the callback synchronously on creation', () => {
      const spy = vi.fn();
      effect(spy);
      expect(spy).toHaveBeenCalledOnce();
    });

    it('reads the current value of tracked signals', () => {
      const state = new Signal.State(42);
      let captured: number | undefined;

      effect(() => { captured = state.get(); });

      expect(captured).toBe(42);
    });
  });

  describe('reactivity', () => {
    it('re-runs when a tracked signal changes', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();

      effect(() => { spy(state.get()); });
      expect(spy).toHaveBeenCalledWith(0);

      state.set(1);
      await flushMicrotasks();

      expect(spy).toHaveBeenCalledWith(1);
      expect(spy).toHaveBeenCalledTimes(2);
    });

    it('keeps running after its run writes a State it reads through a computed', async () => {
      const items = new Signal.State<number[]>([]);
      const total = new Signal.Computed(() => items.get().length);
      const seen = new Array<number>();
      effect(() => {
        const count = total.get();
        seen.push(count);
        if (count > 3) {
          items.set(Signal.subtle.untrack(() => items.get()).slice(0, 3));
        }
      });

      items.set([1, 2, 3, 4, 5]);
      await flushMicrotasks();
      items.set([1, 2, 3, 4, 5, 6]);
      await flushMicrotasks();
      items.set([1]);
      await flushMicrotasks();

      expect(seen).toEqual([0, 5, 6, 1]);
      expect(items.get()).toEqual([1]);
    });

    it('keeps running after its run writes a signal it reads through a writable computed one', async () => {
      const wanted = signal(1);
      const page = writableComputed(() => wanted());
      const seen = new Array<number>();
      effect(() => {
        seen.push(page());
        if (page() > 10) {
          wanted.set(10);
        }
      });

      for (const value of [15, 5, 20]) {
        wanted.set(value);
        await flushMicrotasks();
      }

      expect(seen).toEqual([1, 15, 5, 20]);
      expect(page()).toBe(10);
    });

    it('runs again for the same value set again after it brought it back into its limits, read through a computed one', async () => {
      const source = signal(1);
      for (const typed of [signal(1), writableComputed(() => source())]) {
        const shown = computed(() => typed());
        const seen = new Array<number>();
        const dispose = effect(() => {
          seen.push(shown());
          if (shown() > 10) {
            typed.set(10);
          }
        });

        for (const value of [15, 15, 12, 15]) {
          typed.set(value);
          await flushMicrotasks();
          expect(typed()).toBe(10);
        }

        expect(seen).toEqual([1, 15, 15, 12, 15]);
        dispose();
      }
    });

    it('batches multiple synchronous updates into a single re-run', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();

      effect(() => { spy(state.get()); });

      state.set(1);
      state.set(2);
      state.set(3);
      await flushMicrotasks();

      // Only 2 calls total: initial + one batched re-run
      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy).toHaveBeenLastCalledWith(3);
    });

    it('schedules a single re-run when notified more than once before it', async () => {
      const source = new Signal.State(0);
      const derived = new Signal.Computed(() => source.get() * 2);
      const direct = new Signal.State(0);
      const onBeforeRun = vi.fn();
      const spy = vi.fn();

      effect(() => { spy(derived.get() + direct.get()); }, { onBeforeRun });

      source.set(1); // the effect becomes ~checked~: first notification
      direct.set(1); // then ~dirty~: second notification, already scheduled
      await flushMicrotasks();

      expect(onBeforeRun).toHaveBeenCalledTimes(2);
      expect(spy).toHaveBeenLastCalledWith(3);
    });

    it('tracks multiple signals', async () => {
      const greeting = new Signal.State('hello');
      const subject = new Signal.State('world');
      const spy = vi.fn();

      effect(() => { spy(`${greeting.get()} ${subject.get()}`); });
      expect(spy).toHaveBeenCalledWith('hello world');

      greeting.set('ciao');
      await flushMicrotasks();
      expect(spy).toHaveBeenCalledWith('ciao world');

      subject.set('mondo');
      await flushMicrotasks();
      expect(spy).toHaveBeenCalledWith('ciao mondo');
    });

    it('re-tracks dependencies on each run (dynamic deps)', async () => {
      const toggle = new Signal.State(true);
      const primary = new Signal.State('A');
      const fallback = new Signal.State('B');
      const spy = vi.fn();

      effect(() => {
        spy(toggle.get() ? primary.get() : fallback.get());
      });
      expect(spy).toHaveBeenLastCalledWith('A');

      // Change fallback — should NOT trigger because fallback is not tracked
      fallback.set('B2');
      await flushMicrotasks();
      expect(spy).toHaveBeenCalledTimes(1);

      // Switch branch — now fallback is tracked, primary is not
      toggle.set(false);
      await flushMicrotasks();
      expect(spy).toHaveBeenLastCalledWith('B2');

      // Change primary — should NOT trigger
      primary.set('A2');
      await flushMicrotasks();
      expect(spy).toHaveBeenCalledTimes(2); // initial + toggle switch
    });

    it('does not re-run when set to the same value (equality check)', async () => {
      const state = new Signal.State(1);
      const spy = vi.fn();

      effect(() => { spy(state.get()); });

      state.set(1); // same value
      await flushMicrotasks();

      expect(spy).toHaveBeenCalledTimes(1);
    });
  });

  describe('errors', () => {
    it('rethrows on creation and stops watching', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const onAfterRun = vi.fn();

      expect(() => effect(() => {
        spy(state.get());
        throw new Error('boom');
      }, { onAfterRun })).toThrow('boom');
      expect(onAfterRun).toHaveBeenCalledOnce();

      state.set(1);
      await flushMicrotasks();

      expect(spy).toHaveBeenCalledOnce();
    });

    it('rethrows from a re-run and keeps re-running', () => {
      // The re-runs are executed by hand, so that their exceptions can be asserted
      const tasks: (() => void)[] = [];
      const queueSpy = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });

      try {
        const state = new Signal.State(0);
        const spy = vi.fn();
        const onAfterRun = vi.fn();

        effect(() => {
          spy(state.get());
          if (state.get() > 0) {
            throw new Error('boom');
          }
        }, { onAfterRun });

        state.set(1);
        expect(() => tasks.shift()?.()).toThrow('boom');
        expect(onAfterRun).toHaveBeenCalledTimes(2);

        state.set(2);
        expect(() => tasks.shift()?.()).toThrow('boom');
        expect(spy.mock.calls).toEqual([[0], [1], [2]]);
        // A run that throws does not schedule another one with nothing pending
        expect(tasks).toHaveLength(0);
      } finally {
        queueSpy.mockRestore();
      }
    });
  });

  describe('options', () => {

    describe('onBeforeRun', () => {
      it('is called before the initial execution', () => {
        const order: string[] = [];
        effect(
          () => { order.push('fn'); },
          { onBeforeRun: () => order.push('before') }
        );
        expect(order).toEqual(['before', 'fn']);
      });

      it('is called before each re-run', async () => {
        const state = new Signal.State(0);
        const order: string[] = [];

        effect(
          () => { order.push(`fn(${state.get()})`); },
          { onBeforeRun: () => order.push('before') }
        );

        order.length = 0; // ignore initial run
        state.set(1);
        await flushMicrotasks();

        expect(order).toEqual(['before', 'fn(1)']);
      });
    });

    describe('onAfterRun', () => {
      it('does not schedule a re-run right after the initial execution', async () => {
      const onAfterRun = vi.fn();

      effect(() => {}, { onAfterRun });
      await flushMicrotasks();

      expect(onAfterRun).toHaveBeenCalledOnce();
    });

    it('is called after the initial execution', () => {
        const order: string[] = [];
        effect(
          () => { order.push('fn'); },
          { onAfterRun: () => order.push('after') }
        );
        expect(order).toEqual(['fn', 'after']);
      });

      it('is called after each re-run', async () => {
        const state = new Signal.State(0);
        const order: string[] = [];

        effect(
          () => { order.push(`fn(${state.get()})`); },
          { onAfterRun: () => order.push('after') }
        );

        order.length = 0; // ignore initial run
        state.set(1);
        await flushMicrotasks();

        expect(order).toEqual(['fn(1)', 'after']);
      });
    });

    describe('onBeforeRun + onAfterRun together', () => {
      it('wraps each run with before and after hooks in the correct order', async () => {
        const state = new Signal.State(0);
        const order: string[] = [];

        effect(
          () => { order.push(`fn(${state.get()})`); },
          {
            onBeforeRun: () => order.push('before'),
            onAfterRun: () => order.push('after'),
          }
        );

        expect(order).toEqual(['before', 'fn(0)', 'after']);

        order.length = 0;
        state.set(1);
        await flushMicrotasks();

        expect(order).toEqual(['before', 'fn(1)', 'after']);
      });

      it('are not called when fn does not run, because the computed signal it reads kept its value', async () => {
        const source = new Signal.State(1);
        const parity = new Signal.Computed(() => source.get() % 2);
        const order: string[] = [];

        effect(
          () => { order.push(`fn(${parity.get()})`); },
          {
            onBeforeRun: () => order.push('before'),
            onAfterRun: () => order.push('after'),
          }
        );

        order.length = 0;
        source.set(3);
        await flushMicrotasks();

        expect(order).toEqual([]);
      });

      it('are not called by a run scheduled before the effect is disposed', async () => {
        const state = new Signal.State(0);
        const onBeforeRun = vi.fn();
        const onAfterRun = vi.fn();
        const dispose = effect(() => { state.get(); }, { onBeforeRun, onAfterRun });

        state.set(1);
        dispose();
        await flushMicrotasks();

        expect(onBeforeRun).toHaveBeenCalledOnce();
        expect(onAfterRun).toHaveBeenCalledOnce();
      });

      it('do not make the signals they read dependencies of the effect', async () => {
        const state = new Signal.State(0);
        const read = new Signal.State(0);
        const spy = vi.fn();

        effect(
          () => { spy(state.get()); },
          {
            onBeforeRun: () => { read.get(); },
            onAfterRun: () => { read.get(); },
          }
        );

        read.set(1);
        await flushMicrotasks();

        expect(spy).toHaveBeenCalledOnce();
      });
    });

    describe('onCleanup', () => {
      it('is called when the disposer is invoked', () => {
        const spy = vi.fn();
        const dispose = effect(() => {}, { onCleanup: spy });

        expect(spy).not.toHaveBeenCalled();
        dispose();
        expect(spy).toHaveBeenCalledOnce();
      });

      it('is not called before disposal', async () => {
        const state = new Signal.State(0);
        const spy = vi.fn();

        const dispose = effect(() => { state.get(); }, { onCleanup: spy });
        state.set(1);
        await flushMicrotasks();

        expect(spy).not.toHaveBeenCalled();

        dispose();
        expect(spy).toHaveBeenCalledOnce();
      });
    });
  });

  describe('disposal', () => {
    it('returns a disposer function', () => {
      const dispose = effect(() => {});
      expect(typeof dispose).toBe('function');
    });

    it('stops re-running after disposal', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();

      const dispose = effect(() => { spy(state.get()); });
      expect(spy).toHaveBeenCalledTimes(1);

      dispose();

      state.set(1);
      await flushMicrotasks();

      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('stops re-running after disposal when created in the run of another effect, which it is no dependency of', async () => {
      const other = new Signal.State(0);
      const state = new Signal.State(0);
      const outer = vi.fn();
      const inner = vi.fn();
      let disposeInner: () => void = () => undefined;
      const disposeOuter = effect(() => {
        outer(other.get());
        disposeInner = effect(() => { inner(state.get()); });
      });

      state.set(1);
      await flushMicrotasks();
      expect(inner).toHaveBeenCalledTimes(2);
      expect(outer).toHaveBeenCalledOnce();

      disposeInner();
      state.set(2);
      await flushMicrotasks();
      state.set(3);
      await flushMicrotasks();

      expect(inner).toHaveBeenCalledTimes(2);
      disposeOuter();
    });

    it('does nothing when called a second time', () => {
      const onCleanup = vi.fn();
      const dispose = effect(() => {}, { onCleanup });
      dispose();
      expect(() => dispose()).not.toThrow();
      expect(onCleanup).toHaveBeenCalledOnce();
    });
  });

  describe('host', () => {
    /**
     * Runs the test with the given effect creator as the one of the host, then removes the host.
     */
    const withHost = (create: _ReactivityHost['effect'], test: () => Promise<void> | void) => async () => {
      setReactivityHost({ effect: create });
      try {
        await test();
      } finally {
        setReactivityHost(undefined);
      }
    };

    const disposer = vi.fn();
    const create = vi.fn(() => disposer);
    it('is created through the host in use, which on a server creates no effect', withHost(create, () => {
      const spy = vi.fn();
      const options = { onCleanup: vi.fn() };

      const dispose = effect(spy, options);
      dispose();

      expect(create).toHaveBeenCalledWith(spy, options);
      expect(spy).not.toHaveBeenCalled();
      expect(dispose).toBe(disposer);
      expect(disposer).toHaveBeenCalledOnce();
    }));

    it('is disposed by its disposer when the host in use returns the effect itself', withHost(createEffect, async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const dispose = effect(() => { spy(state.get()); });

      dispose();
      state.set(1);
      await flushMicrotasks();

      expect(spy).toHaveBeenCalledOnce();
    }));
  });
});
