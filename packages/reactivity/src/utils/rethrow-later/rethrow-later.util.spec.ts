import { describe, expect, it, vi } from 'vitest';
import { rethrowLater } from './rethrow-later.util';

describe('rethrowLater', () => {
  it('throws the error in a microtask, not to its caller', () => {
    const tasks: Array<() => void> = [];
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => void tasks.push(task));
    const error = new Error('boom');
    rethrowLater(error);
    queue.mockRestore();

    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toThrow(error);
  });
});
