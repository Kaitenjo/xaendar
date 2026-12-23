import { afterEach, describe, expect, it, vi } from 'vitest';
import { RELOAD_MODULE_CODE } from './reload-module';

afterEach(() => vi.unstubAllGlobals());

/**
 * Evaluates the module as the page does, before the application.
 */
const evaluate = (name: string): Promise<unknown> => import(`data:text/javascript,${encodeURIComponent(`${RELOAD_MODULE_CODE.replace('import.meta.hot', 'globalThis.hot')}// ${name}`)}`);

describe('RELOAD_MODULE_CODE', () => {
  it('makes the dev server load the page again whatever listens to its navigations', async () => {
    const hot = { on: vi.fn() };
    const navigation = new EventTarget();
    const router = vi.fn();
    vi.stubGlobal('navigation', navigation);
    vi.stubGlobal('hot', hot);
    await evaluate('router');
    navigation.addEventListener('navigate', router);
    const navigate = (navigationType: string): boolean => navigation.dispatchEvent(Object.assign(new Event('navigate'), { navigationType }));
    navigate('reload');
    expect(router).toHaveBeenCalledTimes(1);

    const [name, listener] = hot.on.mock.calls[0] as [string, () => void];
    listener();
    navigate('reload');
    expect(name).toBe('vite:beforeFullReload');
    expect(router).toHaveBeenCalledTimes(1);

    navigate('push');
    expect(router).toHaveBeenCalledTimes(2);
  });

  it('does nothing in a browser without the Navigation API', async () => {
    vi.stubGlobal('navigation', undefined);
    await expect(evaluate('without navigation')).resolves.toBeDefined();
  });
});
