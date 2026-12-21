import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the origin of the site', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('is unknown where nothing defines it, as in the tests and without the plugin of build-tools', async () => {
    expect((await import('./site-origin.utils')).SITE_ORIGIN).toBeUndefined();
  });

  it('is the one the plugin of build-tools defines', async () => {
    vi.stubGlobal('__XAENDAR_ORIGIN__', 'https://example.com');
    vi.resetModules();
    expect((await import('./site-origin.utils')).SITE_ORIGIN).toBe('https://example.com');
  });
});
