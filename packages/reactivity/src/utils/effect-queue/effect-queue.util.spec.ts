import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { createEffectWatcher, nextEffectOrder, effectsQueued, queueUpdate, queueWatcher } = await import('./effect-queue.util');
const { createEffect } = await import('../../models/effect/effect');

/**
 * The watcher of an effect created now, recording its calls, whose pending computed signal runs `run`.
 */
function fakeWatcher(run: () => void = () => undefined) {
  const pending = { get: vi.fn(run) };
  const watcher = createEffectWatcher(nextEffectOrder()) as ThisParameterType<typeof queueWatcher>;
  return { pending, watcher: Object.assign(watcher, { getPending: vi.fn(() => [pending]), watch: vi.fn() }) };
}

/**
 * Runs `queueMicrotask` by hand, returning the tasks it was given.
 */
function captureMicrotasks(): Array<() => void> {
  const tasks = new Array<() => void>();
  vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });
  return tasks;
}

describe('queueWatcher', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('evaluates the pending computed signals of the queued watchers in a single microtask, in order, re-arming each one', () => {
    const tasks = captureMicrotasks();
    const order = new Array<string>();
    const first = fakeWatcher(() => order.push('first'));
    const second = fakeWatcher(() => order.push('second'));

    queueWatcher.call(first.watcher);
    queueWatcher.call(second.watcher);
    expect(tasks).toHaveLength(1);
    tasks.shift()!();

    expect(order).toEqual(['first', 'second']);
    expect(first.watcher.watch).toHaveBeenCalledExactlyOnceWith();
  });

  it('runs in the same microtask the watchers queued while it runs, then schedules a new one for the next round', () => {
    const tasks = captureMicrotasks();
    const later = fakeWatcher();
    const first = fakeWatcher(() => queueWatcher.call(later.watcher));
    queueWatcher.call(first.watcher);

    tasks.shift()!();
    expect(later.pending.get).toHaveBeenCalledOnce();
    expect(tasks).toHaveLength(0);

    queueWatcher.call(later.watcher);
    expect(tasks).toHaveLength(1);
    tasks.shift()!();
    expect(later.pending.get).toHaveBeenCalledTimes(2);
  });

  it('rethrows the error of an effect, re-arming its watcher and running the ones after it in another microtask', () => {
    const tasks = captureMicrotasks();
    const failing = fakeWatcher(() => {
      throw new Error('boom');
    });
    const after = fakeWatcher();
    queueWatcher.call(failing.watcher);
    queueWatcher.call(after.watcher);

    expect(() => tasks.shift()!()).toThrow('boom');
    expect(failing.watcher.watch).toHaveBeenCalledOnce();
    expect(after.pending.get).not.toHaveBeenCalled();
    expect(tasks).toHaveLength(1);

    tasks.shift()!();
    expect(after.pending.get).toHaveBeenCalledOnce();
  });

  it('empties the queue when the last effect throws, so that the next watcher schedules a microtask', () => {
    const tasks = captureMicrotasks();
    queueWatcher.call(fakeWatcher(() => {
      throw new Error('boom');
    }).watcher);

    expect(() => tasks.shift()!()).toThrow('boom');
    expect(tasks).toHaveLength(0);

    queueWatcher.call(fakeWatcher().watcher);
    expect(tasks).toHaveLength(1);
    tasks.shift()!();
  });
});

describe('queueWatcher, notified out of the order the effects were created in', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('runs the effects in the order they were created, never before an update queued before them', () => {
    const tasks = captureMicrotasks();
    const order = new Array<number>();
    const watchers = Array.from({ length: 9 }, (_, i) => fakeWatcher(() => order.push(i)).watcher);
    [8, 1, 4].forEach(i => queueWatcher.call(watchers[i]));
    queueUpdate(() => order.push(-1), undefined);
    [5, 7, 3, 0, 6, 2].forEach(i => queueWatcher.call(watchers[i]));
    tasks.shift()!();

    expect(order).toEqual([1, 4, 8, -1, 0, 2, 3, 5, 6, 7]);
  });

  it('puts an effect notified while the queue runs before the newer ones not run yet', () => {
    const tasks = captureMicrotasks();
    const order = new Array<number>();
    const watchers = Array.from({ length: 5 }, (_, i) => fakeWatcher(() => {
      order.push(i);
      if (i === 2 && order.length === 1) {
        [3, 0].forEach(index => queueWatcher.call(watchers[index]));
      }
    }).watcher);
    queueWatcher.call(watchers[2]);
    queueWatcher.call(watchers[4]);
    tasks.shift()!();

    expect(order).toEqual([2, 0, 3, 4]);
  });

  it('looks at a few of the effects queued to put each one in its place, however many they are', () => {
    const tasks = captureMicrotasks();
    const reads = vi.fn();
    const watchers = Array.from({ length: 1024 }, (_, i) => {
      const { watcher } = fakeWatcher();
      return Object.defineProperty(watcher, Object.getOwnPropertySymbols(watcher)[0], {
        get: () => {
          reads();
          return i;
        }
      });
    });
    watchers.reverse().forEach(watcher => queueWatcher.call(watcher));
    tasks.shift()!();

    expect(reads.mock.calls.length).toBeLessThan(watchers.length * 13);
  });
});

describe('queueUpdate', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls the update with its argument among the effects, in the order they were queued, in a single microtask', () => {
    const tasks = captureMicrotasks();
    const order = new Array<string>();
    const first = fakeWatcher(() => order.push('first'));
    const last = fakeWatcher(() => order.push('last'));
    const update = vi.fn((argument: string) => { order.push(argument); });

    queueWatcher.call(first.watcher);
    queueUpdate(update, 'update');
    queueWatcher.call(last.watcher);
    expect(tasks).toHaveLength(1);
    tasks.shift()!();

    expect(order).toEqual(['first', 'update', 'last']);
    expect(update).toHaveBeenCalledExactlyOnceWith('update');
  });

  it('calls the update given a creation number after the effect holding it, notified later or not, and before the ones created later', () => {
    const tasks = captureMicrotasks();
    const order = new Array<string>();
    const state = new Signal.State(0);
    const old = createEffect(() => { order.push(`old ${ state.get() }`); });
    const recent = createEffect(() => { order.push(`recent ${ state.get() }`); });
    order.length = 0;
    queueUpdate(argument => order.push(argument), 'update', old.order);
    state.set(1);
    tasks.shift()!();

    expect(order).toEqual(['old 1', 'update', 'recent 1']);
    old.dispose();
    recent.dispose();
  });

  it('tells whether others are queued behind the one running', () => {
    const tasks = captureMicrotasks();
    const queued = new Array<boolean>();
    expect(effectsQueued()).toBe(false);
    queueUpdate(() => queued.push(effectsQueued()), undefined);
    queueUpdate(() => queued.push(effectsQueued()), undefined);
    expect(effectsQueued()).toBe(true);
    tasks.shift()!();

    expect(queued).toEqual([true, false]);
    expect(effectsQueued()).toBe(false);
  });

  it('schedules the microtask when nothing else is queued, and runs the updates queued while it runs', () => {
    const tasks = captureMicrotasks();
    const later = vi.fn();
    const update = vi.fn((argument: number) => queueUpdate(later, argument + 1));
    queueUpdate(update, 1);
    expect(tasks).toHaveLength(1);

    tasks.shift()!();
    expect(later).toHaveBeenCalledExactlyOnceWith(2);
    expect(tasks).toHaveLength(0);
  });

  it('rethrows the error of an update, running the entries after it in another microtask', () => {
    const tasks = captureMicrotasks();
    const after = vi.fn();
    queueUpdate(() => {
      throw new Error('boom');
    }, undefined);
    queueUpdate(after, 'after');

    expect(() => tasks.shift()!()).toThrow('boom');
    expect(after).not.toHaveBeenCalled();
    expect(tasks).toHaveLength(1);

    tasks.shift()!();
    expect(after).toHaveBeenCalledExactlyOnceWith('after');
  });
});
