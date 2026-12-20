import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectMicrotaskErrors, collectWarnings } from './global-collectors';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('collectWarnings', () => {
  it('stops a collection once, whatever the number of calls, the other collections going on', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const first = new Array<unknown[]>();
    const second = new Array<unknown[]>();
    const stopFirst = collectWarnings(args => first.push(args));
    const stopSecond = collectWarnings(args => second.push(args));

    stopFirst();
    stopFirst();
    console.warn('second', 2);

    expect(first).toEqual([]);
    expect(second).toEqual([['second', 2]]);
    expect(console.warn).not.toBe(warn);
    stopSecond();
    expect(console.warn).toBe(warn);
    expect(warn).toHaveBeenCalledWith('second', 2);
  });

  it('collects a warning once when the next collection wraps a spy left around the former replacement', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const stopFormer = collectWarnings(() => undefined);
    const spy = vi.spyOn(console, 'warn');
    stopFormer();

    expect(console.warn).toBe(spy);
    const collected = new Array<unknown[]>();
    const stop = collectWarnings(args => collected.push(args));
    console.warn('once');
    stop();

    expect(collected).toEqual([['once']]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(console.warn).toBe(spy);
  });
});

describe('collectMicrotaskErrors', () => {
  it('gives an error to every collection running when its microtask was queued, and throws it once none of them is', async () => {
    const thrown = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queue(() => {
      try {
        callback();
      } catch (error) {
        thrown.push(error);
      }
    }));
    const spy = globalThis.queueMicrotask;
    const first = new Array<unknown>();
    const second = new Array<unknown>();
    const stopFirst = collectMicrotaskErrors(error => first.push(error));
    const stopSecond = collectMicrotaskErrors(error => second.push(error));
    const both = new Error('both');
    const late = new Error('late');

    queueMicrotask(() => {
      throw both;
    });
    await Promise.resolve();
    queueMicrotask(() => {
      throw late;
    });
    stopSecond();
    stopFirst();
    await Promise.resolve();

    expect(first).toEqual([both]);
    expect(second).toEqual([both]);
    expect(thrown).toEqual([late]);
    expect(globalThis.queueMicrotask).toBe(spy);
  });

  it('gives an error to the collections running when its microtask was queued, not to one started meanwhile', async () => {
    const thrown = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queue(() => {
      try {
        callback();
      } catch (error) {
        thrown.push(error);
      }
    }));
    const first = new Array<unknown>();
    const second = new Array<unknown>();
    const third = new Array<unknown>();
    const stopFirst = collectMicrotaskErrors(error => first.push(error));
    const before = new Error('before');
    const kept = new Error('kept');
    const after = new Error('after');

    queueMicrotask(() => {
      throw before;
    });
    const stopSecond = collectMicrotaskErrors(error => second.push(error));
    queueMicrotask(() => {
      throw kept;
    });
    stopFirst();
    await Promise.resolve();
    const stopThird = collectMicrotaskErrors(error => third.push(error));
    queueMicrotask(() => {
      throw after;
    });
    stopSecond();
    await Promise.resolve();
    stopThird();

    expect(first).toEqual([]);
    expect(second).toEqual([kept]);
    expect(third).toEqual([after]);
    expect(thrown).toEqual([before]);
  });
});
