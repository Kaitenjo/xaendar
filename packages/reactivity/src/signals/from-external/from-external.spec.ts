import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { effect } from '../effect/effect';
import { signal } from '../signal/signal';
import { fromExternal } from './from-external';

loadSignals();

/**
 * Lets the queued microtasks run.
 */
const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

/**
 * A store of another library: its state, and the listeners told of its changes.
 */
function createStore<State>(state: State) {
  const listeners = new Set<() => void>();
  return {
    listeners,
    getState: () => state,
    setState(next: State): void {
      state = next;
      listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }
  };
}

describe('fromExternal', () => {
  it('follows a store while something reads it, and reads it each time otherwise', async () => {
    const store = createStore({ count: 1 });
    const count = fromExternal(store.subscribe, () => store.getState().count);
    expect(count()).toBe(1);
    store.setState({ count: 2 });
    expect(count()).toBe(2);

    const read = vi.fn();
    const dispose = effect(() => read(count()));
    // Changed before the subscription, which starts in a microtask
    store.setState({ count: 3 });
    await settled();
    expect(store.listeners.size).toBe(1);
    store.setState({ count: 4 });
    await settled();
    expect(read.mock.calls).toEqual([[2], [3], [4]]);

    dispose();
    await settled();
    expect(store.listeners.size).toBe(0);
    store.setState({ count: 5 });
    expect(count()).toBe(5);
  });

  it('gives the error the store throws, and tracks nothing it reads', async () => {
    const other = signal(1);
    let changed!: () => void;
    let broken = false;
    const value = fromExternal(listener => { changed = listener; }, () => {
      if (broken) {
        throw new Error('broken');
      }

      return other();
    });
    const read = vi.fn();
    const dispose = effect(() => {
      try {
        read(value());
      } catch (error) {
        read((error as Error).message);
      }
    });
    await settled();
    other.set(2);
    await settled();
    expect(read.mock.calls).toEqual([[1]]);
    broken = true;
    changed();
    await settled();
    broken = false;
    changed();
    await settled();
    expect(read.mock.calls).toEqual([[1], ['broken'], [2]]);
    dispose();
  });
});
