import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the flags of the build', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('keep the code of the server and no origin where nothing defines them, as in the tests', async () => {
    expect(await import('./build-flags.utils')).toMatchObject({ SERVER: true, HYDRATION: true, DEV: false, SITE_ORIGIN: undefined });
  });

  it('follow the values the plugin of build-tools defines', async () => {
    vi.stubGlobal('__XAENDAR_SERVER__', false);
    vi.stubGlobal('__XAENDAR_HYDRATION__', false);
    vi.stubGlobal('__XAENDAR_DEV__', true);
    vi.stubGlobal('__XAENDAR_ORIGIN__', 'https://shop.example');
    vi.resetModules();
    expect(await import('./build-flags.utils')).toMatchObject({ SERVER: false, HYDRATION: false, DEV: true, SITE_ORIGIN: 'https://shop.example' });
  });
});
