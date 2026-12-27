import { afterEach, describe, expect, it, vi } from 'vitest';

describe('loadSignals', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    Reflect.deleteProperty(globalThis, 'Signal');
  });

  it.each([
    ['sets dev mode as asked in development', true],
    ['leaves dev mode off in a build for production, whatever it is given', false]
  ])('%s', async (_, dev) => {
    vi.stubGlobal('__XAENDAR_DEV__', dev);
    vi.resetModules();
    const { loadSignals } = await import('./load-signals');
    const { isDevMode } = await import('./utils/dev-mode/dev-mode');

    loadSignals({ devMode: true });

    expect(isDevMode()).toBe(dev);
  });

  it('leaves a Signal defined already as it is', async () => {
    const defined = {};
    vi.stubGlobal('Signal', defined);
    const { loadSignals } = await import('./load-signals');

    loadSignals();

    expect(globalThis.Signal).toBe(defined);
  });

  it('takes the place of an element with id="Signal", which the global object inherits', async () => {
    const page = Object.getPrototypeOf(globalThis);
    Object.defineProperty(page, 'Signal', { value: { id: 'Signal' }, writable: true, configurable: true });
    try {
      const { loadSignals } = await import('./load-signals');

      loadSignals();

      expect(new Signal.State(1).get()).toBe(1);
    } finally {
      Reflect.deleteProperty(page, 'Signal');
    }
  });

  it('names the options watched and unwatched with the symbols of the proposal', async () => {
    vi.stubGlobal('Signal', undefined);
    const { loadSignals } = await import('./load-signals');
    loadSignals();
    const [watched, unwatched] = [vi.fn(), vi.fn()];
    const state = new Signal.State(0, { [Signal.subtle.watched]: watched, [Signal.subtle.unwatched]: unwatched });
    const watcher = new Signal.subtle.Watcher(() => {});

    watcher.watch(state);
    expect([watched.mock.calls.length, unwatched.mock.calls.length]).toEqual([1, 0]);
    watcher.unwatch(state);
    expect([watched.mock.calls.length, unwatched.mock.calls.length]).toEqual([1, 1]);
  });
});
