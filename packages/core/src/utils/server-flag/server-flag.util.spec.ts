import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Evaluates the module again, with the identifier the bundler replaces defined as given.
 */
async function serverWith(value: unknown): Promise<boolean> {
  vi.stubGlobal('__XAENDAR_SERVER__', value);
  vi.resetModules();
  return (await import('./server-flag.util')).SERVER;
}

describe('SERVER', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('is on where nothing defines it, as in the tests', async () => {
    expect((await import('./server-flag.util')).SERVER).toBe(true);
    expect(await serverWith(undefined)).toBe(true);
  });

  it('follows the value the plugin defines', async () => {
    expect(await serverWith(false)).toBe(false);
    expect(await serverWith(true)).toBe(true);
  });
});
