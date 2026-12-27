import { afterEach, describe, expect, it, vi } from 'vitest';

describe('loadSignals', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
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
});
