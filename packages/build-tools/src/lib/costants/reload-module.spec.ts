import { afterEach, describe, expect, it, vi } from 'vitest';
import { RELOAD_MODULE_CODE } from './reload-module';

afterEach(() => vi.unstubAllGlobals());

/**
 * Evaluates the module as the page does, before the application.
 */
const evaluate = (name: string): Promise<unknown> => import(`data:text/javascript,${encodeURIComponent(`${RELOAD_MODULE_CODE.replaceAll('import.meta.hot', 'globalThis.hot')}// ${name}`)}`);

describe('RELOAD_MODULE_CODE', () => {
  it.each([
    ['the dev server load the page again', 'vite:beforeFullReload'],
    ['the page load again once the server it lost restarted', 'vite:ws:disconnect']
  ])('makes %s whatever listens to its navigations', async (_title, announced) => {
    const hot = { on: vi.fn() };
    const navigation = new EventTarget();
    const router = vi.fn();
    vi.stubGlobal('navigation', navigation);
    vi.stubGlobal('hot', hot);
    await evaluate(announced);
    navigation.addEventListener('navigate', router);
    const navigate = (navigationType: string): boolean => navigation.dispatchEvent(Object.assign(new Event('navigate'), { navigationType }));
    navigate('reload');
    expect(router).toHaveBeenCalledTimes(1);

    const [, listener] = hot.on.mock.calls.find(([name]) => name === announced) as [string, () => void];
    listener();
    navigate('reload');
    expect(router).toHaveBeenCalledTimes(1);

    navigate('push');
    expect(router).toHaveBeenCalledTimes(2);
  });

  it('lets the first update load the page again while it shows the overlay of an error', async () => {
    const hot = { on: vi.fn() };
    const navigation = new EventTarget();
    const router = vi.fn();
    const querySelector = vi.fn(() => ({}));
    vi.stubGlobal('navigation', navigation);
    vi.stubGlobal('hot', hot);
    vi.stubGlobal('document', { querySelector });
    await evaluate('overlay');
    navigation.addEventListener('navigate', router);
    const reload = () => navigation.dispatchEvent(Object.assign(new Event('navigate'), { navigationType: 'reload' }));
    const [name, listener] = hot.on.mock.calls[1] as [string, () => void];
    expect(name).toBe('vite:beforeUpdate');

    listener();
    // WebKit dispatches the event after a timer
    await new Promise(resolve => setTimeout(resolve));
    reload();
    expect(router).not.toHaveBeenCalled();
    expect(querySelector).toHaveBeenCalledWith('vite-error-overlay');
  });

  it('leaves the reloads to the application once an update loaded nothing again', async () => {
    const hot = { on: vi.fn() };
    const navigation = new EventTarget();
    const router = vi.fn();
    const querySelector = vi.fn<() => object | null>(() => null);
    vi.stubGlobal('navigation', navigation);
    vi.stubGlobal('hot', hot);
    vi.stubGlobal('document', { querySelector });
    await evaluate('updated');
    navigation.addEventListener('navigate', router);
    const reload = () => navigation.dispatchEvent(Object.assign(new Event('navigate'), { navigationType: 'reload' }));
    const [, listener] = hot.on.mock.calls[1] as [string, () => void];

    listener();
    reload();
    // Vite only removes the overlay of an error found later
    querySelector.mockReturnValue({});
    listener();
    reload();
    expect(router).toHaveBeenCalledTimes(2);
  });

  it('does nothing in a browser without the Navigation API', async () => {
    vi.stubGlobal('navigation', undefined);
    await expect(evaluate('without navigation')).resolves.toBeDefined();
  });
});
