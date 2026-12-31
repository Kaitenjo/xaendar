import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Effect } from '../../types/effect.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _runBinding, createEffect } = await import('./effect');
const { DEVTOOLS } = await import('../../utils/devtools-hook/devtools-hook.util');

/**
 * Waits for the microtask running the queued effects, and for the ones it schedules.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * Runs `queueMicrotask` by hand, returning the tasks it was given.
 */
function captureMicrotasks(): Array<() => void> {
  const tasks = new Array<() => void>();
  vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });
  return tasks;
}

describe('createEffect', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('first run (rule 4)', () => {
    it('runs the callback synchronously, with its three arguments', () => {
      const callback = vi.fn();
      createEffect(callback, undefined, 'a', 2, true);
      expect(callback).toHaveBeenCalledExactlyOnceWith('a', 2, true);
    });

    it('is the computed signal its callback runs in, depending on the signals the callback reads', () => {
      const state = new Signal.State(1);
      const effect = createEffect(() => state.get());

      expect(effect).toBeInstanceOf(Signal.Computed);
      expect(Signal.subtle.introspectSources(effect)).toEqual([state]);
      expect(Signal.subtle.hasSinks(state)).toBe(true);
    });

    it('is torn down and rethrows when the first run throws, without calling onCleanup', async () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => {
        state.get();
        throw new Error('boom');
      });
      const onCleanup = vi.fn();

      expect(() => createEffect(callback, { onCleanup })).toThrow('boom');
      expect(Signal.subtle.hasSinks(state)).toBe(false);

      state.set(1);
      await flush();
      expect(callback).toHaveBeenCalledOnce();
      expect(onCleanup).not.toHaveBeenCalled();
    });
  });

  describe('re-runs', () => {
    it('runs once however many times it is notified before it runs (rule 2)', async () => {
      const first = new Signal.State(0);
      const second = new Signal.State(0);
      const callback = vi.fn(() => first.get() + second.get());
      createEffect(callback);

      first.set(1);
      second.set(1);
      first.set(2);
      await flush();

      expect(callback).toHaveBeenCalledTimes(2);
    });

    it('runs the effects in the order they were created, whatever order notified them, in a single microtask (rule 2)', async () => {
      const states = [new Signal.State(0), new Signal.State(0), new Signal.State(0)];
      const order = new Array<number>();
      for (let i = 0; i < states.length; i++) {
        createEffect((index: number) => {
          if (states[index].get()) {
            order.push(index);
          }
        }, undefined, i);
      }

      const queueSpy = vi.spyOn(globalThis, 'queueMicrotask');
      states[2].set(1);
      states[0].set(1);
      states[1].set(1);
      expect(queueSpy).toHaveBeenCalledOnce();
      queueSpy.mockRestore();
      await flush();

      expect(order).toEqual([0, 1, 2]);
    });

    it('runs the effect of a block before the bindings of its content, though they subscribed first, so that it removes them first', async () => {
      const flag = new Signal.State(true);
      const user = new Signal.State<{ name: string } | null>({ name: 'Ada' });
      const names = new Array<string>();
      let child: Effect | null = null;
      _runBinding(() => {
        if (flag.get() || user.get()) {
          child ??= _runBinding(() => names.push(user.get()?.name ?? 'no user'), null) as Effect;
        } else {
          child?.dispose();
          child = null;
        }
      }, null);

      flag.set(false);
      await flush();
      user.set(null);
      await flush();

      expect(names).toEqual(['Ada']);
      expect(child).toBeNull();
    });

    it('runs an effect notified while the queue runs after the entries already run, and after an update queued', async () => {
      const { queueUpdate } = await import('../../utils/effect-queue/effect-queue.util');
      const [first, second] = [new Signal.State(0), new Signal.State(0)];
      const order = new Array<string>();
      createEffect(() => first.get() && order.push('first'));
      createEffect(() => {
        if (second.get()) {
          order.push('second');
          first.set(second.get());
        }
      });

      second.set(1);
      queueUpdate((label: string) => order.push(label), 'update');
      await flush();
      expect(order).toEqual(['second', 'update', 'first']);

      order.length = 0;
      second.set(2);
      await flush();
      expect(order).toEqual(['second', 'first']);
    });

    it('runs, in the same round, an effect notified while the queue runs by a signal another effect writes (rule 1)', async () => {
      const source = new Signal.State(0);
      const derived = new Signal.State(0);
      const seen = new Array<number>();
      createEffect(() => derived.set(source.get() * 10));
      createEffect(() => seen.push(derived.get()));

      source.set(1);
      await Promise.resolve();

      expect(seen).toEqual([0, 10]);
    });

    it('runs with the last values an effect whose signals another effect writes while it is queued (rule 1)', async () => {
      const source = new Signal.State(0);
      const shared = new Signal.State(0);
      const seen = new Array<number>();
      createEffect(() => {
        if (source.get()) {
          shared.set(source.get());
        }
      });
      createEffect(() => seen.push(shared.get() + source.get()));

      source.set(5);
      await flush();

      expect(seen).toEqual([0, 10]);
    });

    it('is not notified by the writes of its own run to the signals it reads, as with a computed signal', async () => {
      const count = new Signal.State(0);
      const callback = vi.fn(() => {
        count.set(count.get() + 1);
      });
      createEffect(callback);
      await flush();
      expect(callback).toHaveBeenCalledOnce();

      count.set(10);
      await flush();
      expect(callback).toHaveBeenCalledTimes(2);
      expect(count.get()).toBe(11);
    });

    it('does not run when the computed signals it read keep their value, and runs when one changes', async () => {
      const source = new Signal.State(1);
      const parity = new Signal.Computed(() => source.get() % 2);
      const callback = vi.fn(() => parity.get());
      createEffect(callback);

      source.set(3);
      await flush();
      expect(callback).toHaveBeenCalledOnce();

      source.set(4);
      await flush();
      expect(callback).toHaveBeenCalledTimes(2);
    });
  });

  describe('errors (rule 3)', () => {
    it('rethrows the error of a run from the microtask, and runs the effects after it in another one', () => {
      const tasks = captureMicrotasks();
      const state = new Signal.State(0);
      const after = vi.fn(() => state.get());
      createEffect(() => {
        if (state.get()) {
          throw new Error('boom');
        }
      });
      createEffect(after);

      state.set(1);
      expect(() => tasks.shift()!()).toThrow('boom');
      expect(after).toHaveBeenCalledOnce();
      expect(tasks).toHaveLength(1);

      tasks.shift()!();
      expect(after).toHaveBeenCalledTimes(2);
      expect(tasks).toHaveLength(0);
    });

    it('keeps running after a run throws', () => {
      const tasks = captureMicrotasks();
      const state = new Signal.State(0);
      const callback = vi.fn(() => {
        if (state.get()) {
          throw new Error('boom');
        }
      });
      createEffect(callback);

      state.set(1);
      expect(() => tasks.shift()!()).toThrow('boom');
      expect(tasks).toHaveLength(0);
      state.set(2);
      expect(() => tasks.shift()!()).toThrow('boom');
      expect(callback).toHaveBeenCalledTimes(3);
    });
  });

  describe('options (rule 5)', () => {
    it('calls onBeforeRun and onAfterRun around each run, without tracking what they read', async () => {
      const state = new Signal.State(0);
      const hooked = new Signal.State(0);
      const order = new Array<string>();
      createEffect(() => order.push(`run ${state.get()}`), {
        onBeforeRun: () => order.push(`before ${hooked.get()}`),
        onAfterRun: () => order.push(`after ${hooked.get()}`)
      });

      hooked.set(1);
      await flush();
      state.set(1);
      await flush();

      expect(order).toEqual(['before 0', 'run 0', 'after 0', 'before 1', 'run 1', 'after 1']);
    });

    it('runs all the same, and goes on running, when onBeforeRun throws, its error reported in a microtask', () => {
      const tasks = captureMicrotasks();
      const state = new Signal.State(0);
      const callback = vi.fn(() => void state.get());
      createEffect(callback, {
        onBeforeRun: () => {
          if (callback.mock.calls.length < 2) {
            throw new Error('closed already');
          }
        }
      });
      expect(callback).toHaveBeenCalledOnce();
      expect(() => tasks.shift()!()).toThrow('closed already');

      state.set(1);
      tasks.shift()!();
      expect(callback).toHaveBeenCalledTimes(2);
      expect(() => tasks.shift()!()).toThrow('closed already');
      state.set(2);
      tasks.shift()!();
      expect(callback).toHaveBeenCalledTimes(3);
      expect(tasks).toHaveLength(0);
    });

    it('does not run once onBeforeRun disposed it', async () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => void state.get());
      const onAfterRun = vi.fn();
      const onCleanup = vi.fn();
      const effect: { dispose(): void } = createEffect(callback, { onBeforeRun: () => { state.get() && effect.dispose(); }, onAfterRun, onCleanup });
      state.set(1);
      await flush();

      expect(callback).toHaveBeenCalledOnce();
      expect(onAfterRun).toHaveBeenCalledOnce();
      expect(onCleanup).toHaveBeenCalledOnce();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('calls onAfterRun also when the run throws', () => {
      const onAfterRun = vi.fn();
      expect(() => createEffect(() => {
        throw new Error('boom');
      }, { onAfterRun })).toThrow('boom');
      expect(onAfterRun).toHaveBeenCalledOnce();
    });
  });

  describe('dispose (rule 5)', () => {
    it('calls onCleanup, stops depending on its signals and never runs again, also when it is queued', async () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => state.get());
      const onCleanup = vi.fn();
      const effect = createEffect(callback, { onCleanup });

      state.set(1);
      effect.dispose();
      await flush();

      expect(onCleanup).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledOnce();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('calls onCleanup untracked, so that an effect disposing it in its run does not depend on what it reads', async () => {
      const read = new Signal.State(0);
      const inner = createEffect(() => undefined, { onCleanup: () => read.get() });
      const outer = vi.fn(() => inner.dispose());
      createEffect(outer);

      read.set(1);
      await flush();

      expect(outer).toHaveBeenCalledOnce();
      expect(Signal.subtle.hasSinks(read)).toBe(false);
    });

    it('does nothing when it is already disposed, onCleanup included', () => {
      const onCleanup = vi.fn();
      const effect = createEffect(() => undefined, { onCleanup });
      effect.dispose();
      expect(() => effect.dispose()).not.toThrow();
      expect(onCleanup).toHaveBeenCalledOnce();
    });

    it('stops watching also when onCleanup throws', async () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => state.get());
      const effect = createEffect(callback, { onCleanup: () => { throw new Error('cleanup'); } });

      expect(() => effect.dispose()).toThrow('cleanup');
      state.set(1);
      await flush();

      expect(callback).toHaveBeenCalledOnce();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
      expect(() => effect.dispose()).not.toThrow();
    });

    it('does not run when another effect of the same round disposes it before its turn', async () => {
      const state = new Signal.State(0);
      const disposed = vi.fn(() => state.get());
      let target: Effect | undefined = undefined;
      createEffect(() => {
        if (state.get()) {
          target!.dispose();
        }
      });
      target = createEffect(disposed);

      state.set(1);
      await flush();

      expect(disposed).toHaveBeenCalledOnce();
    });

    it('stops depending on its signals when disposed during its own run', async () => {
      const state = new Signal.State(0);
      const holder: { effect?: Effect } = {};
      const callback = vi.fn(() => {
        if (state.get()) {
          holder.effect!.dispose();
        }
      });
      holder.effect = createEffect(callback);

      state.set(1);
      await flush();
      state.set(2);
      await flush();

      expect(callback).toHaveBeenCalledTimes(2);
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });
  });

  describe('settle', () => {
    it('runs before its turn in the queue when a signal it read changed, and only then', async () => {
      const state = new Signal.State(0);
      const seen = new Array<number>();
      const effect = createEffect(() => { seen.push(state.get()); });
      effect.settle();
      expect(seen).toEqual([0]);

      state.set(1);
      effect.settle();
      expect(seen).toEqual([0, 1]);
      await flush();
      expect(seen).toEqual([0, 1]);

      state.set(2);
      await flush();
      expect(seen).toEqual([0, 1, 2]);
    });

    it('is untracked by a computation running around it, and throws the error of its run once', () => {
      const state = new Signal.State(0);
      const effect = createEffect(() => {
        if (state.get()) {
          throw new Error('one');
        }
      });
      const outer = new Signal.Computed(() => effect.settle());
      state.set(1);

      expect(() => outer.get()).toThrow('one');
      expect(Signal.subtle.introspectSources(outer)).toEqual([]);
      expect(() => effect.settle()).not.toThrow();
    });

    it('leaves alone an effect suspended or disposed', () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => state.get());
      const effect = createEffect(callback);
      effect.suspend();
      state.set(1);
      effect.settle();
      effect.dispose();
      effect.settle();
      expect(callback).toHaveBeenCalledOnce();
    });
  });

  describe('suspend and resume', () => {
    it('stops watching while suspended, keeping what it did, then runs at once resuming when a signal it read changed', async () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => state.get());
      const onCleanup = vi.fn();
      const effect = createEffect(callback, { onCleanup });

      effect.suspend();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
      state.set(1);
      await flush();
      expect(callback).toHaveBeenCalledOnce();
      expect(onCleanup).not.toHaveBeenCalled();

      effect.resume();
      expect(callback).toHaveBeenCalledTimes(2);
      state.set(2);
      await flush();
      expect(callback).toHaveBeenCalledTimes(3);
      effect.dispose();
    });

    it('runs nothing resuming when no signal it read changed, and nothing when suspended or resumed twice', () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => state.get());
      const effect = createEffect(callback);

      effect.suspend();
      effect.suspend();
      new Signal.State(0).set(1);
      effect.resume();
      effect.resume();

      expect(callback).toHaveBeenCalledOnce();
      expect(Signal.subtle.hasSinks(state)).toBe(true);
      effect.dispose();
    });

    it('drops a run queued before its suspension', async () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => state.get());
      const effect = createEffect(callback);

      state.set(1);
      effect.suspend();
      await flush();

      expect(callback).toHaveBeenCalledOnce();
      effect.dispose();
    });

    it('is disposed while suspended, calling onCleanup, and resumes no longer', () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => state.get());
      const onCleanup = vi.fn();
      const effect = createEffect(callback, { onCleanup });
      effect.suspend();

      effect.dispose();
      state.set(1);
      effect.resume();
      effect.suspend();

      expect(onCleanup).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledOnce();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('resumes untracked by a computation running around it', () => {
      const state = new Signal.State(0);
      const effect = createEffect(() => state.get());
      effect.suspend();
      state.set(1);
      const outer = new Signal.Computed(() => effect.resume());

      outer.get();

      expect(Signal.subtle.introspectSources(outer)).toEqual([]);
      effect.dispose();
    });

    it('goes on when its own run suspends and resumes it, moving its component, also inside the run of another effect', async () => {
      const before = new Signal.State(0);
      const after = new Signal.State(0);
      const runs: string[] = [];
      const move = (): void => Signal.subtle.untrack(() => {
        moved.suspend();
        moved.resume();
      });
      const moved: Effect = createEffect(() => {
        const read = before.get();
        if (read) {
          read === 1 ? move() : createEffect(move);
        }

        runs.push(`${read} ${after.get()}`);
      });

      for (const state of [before, after, before, after]) {
        state.set(state.get() + 1);
        await flush();
      }

      expect(runs).toEqual(['0 0', '1 0', '1 1', '2 1', '2 2']);
      moved.dispose();
      expect([before, after].map(state => Signal.subtle.hasSinks(state))).toEqual([false, false]);
    });

    it('does not throw again, resuming, the error of a run before its suspension', async () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => {
        if (state.get() === 1) {
          throw new Error('run');
        }
      });
      const effect = createEffect(callback);
      const errors = new Array<unknown>();
      const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(run => Promise.resolve().then(run).catch(error => errors.push(error)));
      state.set(1);
      await new Promise(resolve => setTimeout(resolve));
      queue.mockRestore();
      expect(errors).toHaveLength(1);

      effect.suspend();
      expect(() => effect.resume()).not.toThrow();

      expect(callback).toHaveBeenCalledTimes(2);
      state.set(2);
      await flush();
      expect(callback).toHaveBeenCalledTimes(3);
      effect.dispose();
    });

    it('rethrows the error of the run resuming it, staying watched', async () => {
      const state = new Signal.State(0);
      const error = new Error('run');
      const callback = vi.fn(() => {
        if (state.get() === 1) {
          throw error;
        }
      });
      const effect = createEffect(callback);
      effect.suspend();
      state.set(1);

      expect(() => effect.resume()).toThrow(error);
      state.set(2);
      await flush();
      expect(callback).toHaveBeenCalledTimes(3);
      effect.dispose();
    });

    it('shows what changed meanwhile and stays watched when the watched callback of a signal throws as it resumes', async () => {
      let fails = false;
      const prices = new Signal.State(0, {
        watched: () => {
          if (fails) {
            throw new Error('opening');
          }
        }
      });
      const news = new Signal.State(0);
      let shown = 0;
      const effect = createEffect(() => { shown = prices.get() + news.get(); });
      effect.suspend();
      news.set(5);
      fails = true;

      expect(() => effect.resume()).toThrow('opening');
      expect(shown).toBe(5);
      news.set(7);
      await flush();
      expect(shown).toBe(7);
      effect.dispose();
    });

    it('is watched all the same, the error reported, when the watched callback of a signal its first run read throws', async () => {
      const prices = new Signal.State(1, { watched: () => { throw new Error('opening'); } });
      const news = new Signal.State(1);
      const tasks = new Array<() => void>();
      const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });
      let shown = 0;
      const effect = _runBinding(() => { shown = prices.get() + news.get(); }, undefined) as Effect;
      queue.mockRestore();

      expect(shown).toBe(2);
      expect(tasks.map(task => expect(task).toThrow('opening'))).toHaveLength(1);
      prices.set(3);
      news.set(4);
      await flush();
      expect(shown).toBe(7);
      (effect as Effect).dispose();
    });

    it('suspends and resumes the effect of a binding', async () => {
      const state = new Signal.State(0);
      const callback = vi.fn(() => state.get());
      const effect = _runBinding(callback, undefined) as Effect;

      effect.suspend();
      state.set(1);
      await flush();
      effect.resume();

      expect(callback).toHaveBeenCalledTimes(2);
      effect.dispose();
    });
  });

  describe('nested effects (rule 6)', () => {
    it('runs an effect created inside a run on its own: its re-runs, whose value is always undefined, do not re-run the outer effect', async () => {
      const outerState = new Signal.State(0);
      const innerState = new Signal.State(0);
      const inner = vi.fn(() => innerState.get());
      const holder: { created?: Effect } = {};
      const outerCallback = vi.fn(() => {
        outerState.get();
        holder.created ??= createEffect(inner);
      });
      const outer = createEffect(outerCallback);

      expect(Signal.subtle.introspectSources(outer)).toContain(outerState);
      expect(Signal.subtle.introspectSources(holder.created!)).toEqual([innerState]);

      innerState.set(1);
      await flush();
      expect(inner).toHaveBeenCalledTimes(2);
      expect(outerCallback).toHaveBeenCalledOnce();
    });

    it('runs an effect created while the queue runs, and notified in the same round', async () => {
      const trigger = new Signal.State(0);
      const later = new Signal.State(0);
      const seen = new Array<number>();
      createEffect(() => {
        if (trigger.get()) {
          createEffect(() => seen.push(later.get()));
          later.set(1);
        }
      });

      trigger.set(1);
      await Promise.resolve();

      expect(seen).toEqual([0, 1]);
    });
  });

  it('runs through the hook of the devtools when there is one', () => {
    const callback = vi.fn();
    DEVTOOLS.effect = vi.fn((_effect, run) => run());
    const effect = createEffect(callback);
    expect(DEVTOOLS.effect).toHaveBeenCalledWith(effect, expect.any(Function));
    expect(callback).toHaveBeenCalledOnce();
    DEVTOOLS.effect = undefined;
  });

  it('defines its class once, shared by every effect', () => {
    const first = createEffect(() => undefined);
    const second = createEffect(() => undefined);
    expect(Object.getPrototypeOf(first)).toBe(Object.getPrototypeOf(second));
  });

  it('is watched also when its first run reads no signal, so that it can be disposed', () => {
    const effect = createEffect(() => undefined);
    expect(() => effect.dispose()).not.toThrow();
  });
});

describe('_runBinding', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('runs the callback synchronously, with its three arguments', () => {
    const callback = vi.fn();
    _runBinding(callback, 'a', 2, true);
    expect(callback).toHaveBeenCalledExactlyOnceWith('a', 2, true);
  });

  it('leaves only its creation number when the run reads no signal', () => {
    expect(_runBinding(() => undefined, null)).toEqual(expect.any(Number));
  });

  it('keeps the creation number of the previous run, whether it was an effect or not', () => {
    const state = new Signal.State(1);
    const read = () => { state.get(); };
    const first = _runBinding(() => undefined, null);
    const later = _runBinding(read, null) as Effect;
    const again = _runBinding(read, null, undefined, undefined, first) as Effect;
    const replaced = _runBinding(read, null, undefined, undefined, again) as Effect;

    expect(later.order).toBeGreaterThan(first as number);
    expect(again.order).toBe(first);
    expect(replaced.order).toBe(first);
    expect(_runBinding(() => undefined, null, undefined, undefined, replaced)).toBe(first);
  });

  it('is the effect of the binding when the run reads a signal: watched, it runs again when the signal changes', async () => {
    const state = new Signal.State(1);
    const seen = new Array<number>();
    const effect = _runBinding((source: Signal.State<number>) => { seen.push(source.get()); }, state);

    expect(effect).toBeInstanceOf(Signal.Computed);
    expect(Signal.subtle.hasSinks(state)).toBe(true);

    state.set(2);
    await flush();
    (effect as Effect).dispose();
    state.set(3);
    await flush();

    expect(seen).toEqual([1, 2]);
    expect(Signal.subtle.hasSinks(state)).toBe(false);
  });

  it('rethrows the exception of the run, watching nothing', () => {
    const state = new Signal.State(0);
    expect(() => _runBinding(() => {
      state.get();
      throw new Error('boom');
    }, null)).toThrow('boom');
    expect(Signal.subtle.hasSinks(state)).toBe(false);
  });

  it('runs again when a computed signal it read changes, also when the run writes a signal after reading it', async () => {
    const ready = new Signal.State('a');
    const page = new Signal.Computed(() => ready.get());
    const rendered = new Signal.State(0);
    const seen = new Array<string>();
    // The run reads the computed signal, then writes another signal, as the input of a component rendered by a @switch
    const effect = _runBinding((source: Signal.Computed<string>) => {
      seen.push(source.get());
      rendered.set(rendered.get() + 1);
    }, page);

    expect(seen).toEqual(['a']);
    ready.set('b');
    await flush();
    expect(seen).toEqual(['a', 'b']);
    (effect as Effect).dispose();
  });

  it('runs again at once when a source it read changes value during the run', () => {
    const ready = new Signal.State('a');
    const page = new Signal.Computed(() => ready.get());
    const seen = new Array<string>();
    const effect = _runBinding((source: Signal.Computed<string>) => {
      seen.push(source.get());
      Signal.subtle.untrack(() => ready.set('b'));
    }, page);

    expect(seen).toEqual(['a', 'b']);
    (effect as Effect).dispose();
  });

  it('rethrows the exception of the run bringing it up to date, watching nothing', () => {
    const ready = new Signal.State('a');
    const page = new Signal.Computed(() => ready.get());
    expect(() => _runBinding((source: Signal.Computed<string>) => {
      if (source.get() === 'b') {
        throw new Error('boom');
      }

      Signal.subtle.untrack(() => ready.set('b'));
    }, page)).toThrow('boom');
    expect(Signal.subtle.hasSinks(ready)).toBe(false);
  });

  it('is not a dependency of a computation running around it', async () => {
    const inner = new Signal.State(0);
    const outer = vi.fn();
    const holder: { effect?: Effect | null } = {};
    const effect = createEffect(() => {
      outer();
      holder.effect ??= _runBinding((source: Signal.State<number>) => { source.get(); }, inner) as Effect;
    });

    expect(Signal.subtle.introspectSources(effect)).toEqual([]);
    inner.set(1);
    await flush();
    expect(outer).toHaveBeenCalledOnce();
    expect(holder.effect).toBeInstanceOf(Signal.Computed);
  });
});
