import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the development flag of the router', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('is off where nothing defines it, as in the tests and without the plugin of build-tools', async () => {
    expect((await import('./dev.utils')).DEV).toBe(false);
  });

  it('follows the value the plugin of build-tools defines', async () => {
    vi.stubGlobal('__XAENDAR_DEV__', true);
    vi.resetModules();
    expect((await import('./dev.utils')).DEV).toBe(true);
    vi.stubGlobal('__XAENDAR_DEV__', false);
    vi.resetModules();
    expect((await import('./dev.utils')).DEV).toBe(false);
  });

  it('warns that no route matches a path, naming the route that would', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    (await import('./dev.utils')).warnUnmatched('/abuot');
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/no route matches "\/abuot".*path: '\*\*'/));
  });

  it('warns that a property of the routes needs a feature', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    (await import('./dev.utils')).warnIgnored('keepAlive', 'withKeepAlive');
    expect(warn).toHaveBeenCalledExactlyOnceWith('@xaendar/router: the keepAlive of the routes does nothing without withKeepAlive() in provideRouter');
  });
});
