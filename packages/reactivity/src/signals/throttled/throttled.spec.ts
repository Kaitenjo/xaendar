import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effect } from '../effect/effect';
import { signal } from '../signal/signal';
import { throttled } from './throttled';

loadSignals();

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('throttled', () => {
  it('takes the first change at once, then the last one of each interval', async () => {
    const source = signal(0);
    const value = throttled(source, 100);
    expect(value()).toBe(0);
    const read = vi.fn();
    const dispose = effect(() => read(value()));
    await vi.advanceTimersByTimeAsync(0);

    source.set(1);
    await vi.advanceTimersByTimeAsync(10);
    source.set(2);
    await vi.advanceTimersByTimeAsync(10);
    source.set(3);
    await vi.advanceTimersByTimeAsync(10);
    expect(read.mock.calls).toEqual([[0], [1]]);
    await vi.advanceTimersByTimeAsync(70);
    expect(read.mock.calls).toEqual([[0], [1], [3]]);

    // An interval without changes: the next one is taken at once
    await vi.advanceTimersByTimeAsync(100);
    source.set(4);
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenLastCalledWith(4);

    source.set(5);
    dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(value()).toBe(5);
  });

  it('tells nothing when the source is back to the value it gave', async () => {
    const source = signal(0);
    const read = vi.fn();
    const value = throttled(source, 100);
    const dispose = effect(() => read(value()));
    await vi.advanceTimersByTimeAsync(0);
    source.set(1);
    await vi.advanceTimersByTimeAsync(10);
    source.set(2);
    await vi.advanceTimersByTimeAsync(10);
    source.set(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(read.mock.calls).toEqual([[0], [1]]);
    dispose();
  });
});
