import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effect } from '../effect/effect';
import { signal } from '../signal/signal';
import { debounced } from './debounced';

loadSignals();

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('debounced', () => {
  it('has the value of its source while nothing follows it', () => {
    const source = signal('a');
    const value = debounced(source, 100);
    expect(value()).toBe('a');
    source.set('b');
    expect(value()).toBe('b');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('takes the value of its source once it stayed the same for the delay', async () => {
    const source = signal('a');
    const other = signal(0);
    const read = vi.fn();
    const value = debounced(() => other() < 9 ? source() : '', 100);
    const dispose = effect(() => read(value()));
    await vi.advanceTimersByTimeAsync(200);
    source.set('b');
    await vi.advanceTimersByTimeAsync(60);
    source.set('bc');
    await vi.advanceTimersByTimeAsync(60);
    // Another signal the source reads, its value the same: it does not wait again
    other.set(1);
    await vi.advanceTimersByTimeAsync(39);
    expect(value()).toBe('a');
    await vi.advanceTimersByTimeAsync(1);
    expect(read.mock.calls).toEqual([['a'], ['bc']]);

    source.set('d');
    await vi.advanceTimersByTimeAsync(50);
    dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(value()).toBe('d');
  });

  it('throws the error of its source after the delay', async () => {
    const source = signal(1);
    const seen: unknown[] = [];
    const value = debounced(() => {
      if (source() === 2) {
        throw new Error('two');
      }

      return source();
    }, 100);
    const dispose = effect(() => {
      try {
        seen.push(value());
      } catch (error) {
        seen.push((error as Error).message);
      }
    });
    await vi.advanceTimersByTimeAsync(100);
    source.set(2);
    await vi.advanceTimersByTimeAsync(100);
    source.set(3);
    await vi.advanceTimersByTimeAsync(100);
    expect(seen).toEqual([1, 'two', 3]);
    dispose();
  });
});
