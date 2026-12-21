import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the flags of the build', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('keep everything where nothing defines them, as in the tests and without the plugin of build-tools', async () => {
    const { SERVER, HYDRATION } = await import('./build-flags.utils');
    expect(SERVER).toBe(true);
    expect(HYDRATION).toBe(true);
  });

  it('follow the values the plugin of build-tools defines', async () => {
    vi.stubGlobal('__XAENDAR_SERVER__', false);
    vi.stubGlobal('__XAENDAR_HYDRATION__', false);
    vi.resetModules();
    expect(await import('./build-flags.utils')).toMatchObject({ SERVER: false, HYDRATION: false });
    vi.stubGlobal('__XAENDAR_SERVER__', true);
    vi.stubGlobal('__XAENDAR_HYDRATION__', true);
    vi.resetModules();
    expect(await import('./build-flags.utils')).toMatchObject({ SERVER: true, HYDRATION: true });
  });
});
