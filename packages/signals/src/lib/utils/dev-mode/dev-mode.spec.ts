import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEV_CODE, isDevMode, setDevMode } from './dev-mode';

describe('devMode', () => {
  beforeEach(() => {
    setDevMode(false);
  });

  it('should return false by default', () => {
    expect(isDevMode()).toBe(false);
  });

  it('should set dev mode to true', () => {
    setDevMode(true);
    expect(isDevMode()).toBe(true);
  });

  it('should set dev mode back to false', () => {
    setDevMode(true);
    setDevMode(false);
    expect(isDevMode()).toBe(false);
  });
});

describe('DEV_CODE', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('is on where nothing defines the flag of the development, as in the tests', () => {
    expect(DEV_CODE).toBe(true);
  });

  it('follows the flag the plugin defines', async () => {
    for (const dev of [true, false]) {
      vi.stubGlobal('__XAENDAR_DEV__', dev);
      vi.resetModules();
      expect((await import('./dev-mode')).DEV_CODE).toBe(dev);
    }
  });
});
