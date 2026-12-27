import { afterEach, describe, expect, it, vi } from 'vitest';

describe('DEV_MODE', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([[true], [false]])('is %s as the plugin defines it', async value => {
    vi.stubGlobal('__XAENDAR_DEV__', value);
    vi.resetModules();

    expect((await import('./dev-mode.util')).DEV_MODE).toBe(value);
  });

  it('is on where nothing defines it, also with NODE_ENV=production, as in the compiler run by a build', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();

    expect((await import('./dev-mode.util')).DEV_MODE).toBe(true);
  });
});
