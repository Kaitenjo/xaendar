import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the flag of the build', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('keeps everything where nothing defines it, as in the tests and without the plugin of build-tools', async () => {
    const { SERVER } = await import('./build-flags.utils');
    expect(SERVER).toBe(true);
  });

  it('follows the value the plugin of build-tools defines', async () => {
    vi.stubGlobal('__XAENDAR_SERVER__', false);
    vi.resetModules();
    expect((await import('./build-flags.utils')).SERVER).toBe(false);
    vi.stubGlobal('__XAENDAR_SERVER__', true);
    vi.resetModules();
    expect((await import('./build-flags.utils')).SERVER).toBe(true);
  });
});
