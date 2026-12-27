// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { withErrorComponent } from '../error-component/error-component.feature';
import { withChunkReload } from './chunk-reload.feature';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class ReportsPage extends HTMLElement {}
class ErrorPage extends HTMLElement {}

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param routes - The routes.
 * @param path - The path shown.
 * @returns The router.
 */
async function start(routes: readonly Route[], path = '/'): Promise<Router> {
  (globalThis as { navigation?: unknown }).navigation = new FakeNavigation(ORIGIN + path);
  await provideRoot(provideRouter(routes, withErrorComponent(ErrorPage), withChunkReload()));
  return inject(document, Router);
}

beforeAll(() => {
  loadSignals();
  customElements.define('chunk-reload-home-page', HomePage);
  customElements.define('chunk-reload-reports-page', ReportsPage);
  customElements.define('chunk-reload-error-page', ErrorPage);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.restoreAllMocks();
});

describe('withChunkReload()', () => {
  it('loads the document at the destination when a lazy route fails to load, showing nothing', async () => {
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => {});
    const load = vi.fn<() => Promise<CustomElementConstructor>>().mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module')).mockResolvedValue(ReportsPage);
    const router = await start([{ path: '', component: HomePage }, { path: 'reports', load }]);

    await router.navigate('/reports?year=2026#q3');

    expect(assign).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/reports?year=2026#q3`);
    expect(router.path()).toBe('/');
    expect(router.error()).toBeUndefined();

    // the next navigation tries again
    await router.navigate('/reports');
    expect(assign).toHaveBeenCalledTimes(1);
    expect(router.matches()[0].load).toBe(load);
    expect(router.path()).toBe('/reports');
  });

  it('loads again the URL the address bar shows already, leaving the navigation the browser tells about', async () => {
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => {});
    // as a browser, which tells the Navigation API about the document it loads again
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => void navigation.reload());
    const load = vi.fn<() => Promise<CustomElementConstructor>>().mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
    const router = await start([{ path: '', component: HomePage }, { path: 'reports', load }]);
    // the intercepted navigation committed its URL: assigned, an URL with a fragment would only scroll
    vi.spyOn(location, 'href', 'get').mockReturnValue(`${ORIGIN}/reports#q3`);

    await router.navigate('/reports#q3');

    expect(reload).toHaveBeenCalledOnce();
    expect(assign).not.toHaveBeenCalled();
    // the reload was left to the browser: the route was not loaded a second time
    expect(load).toHaveBeenCalledOnce();
  });

  it('leaves the reload to the browser when it tells about it in a later task, as WebKit does, the URL staying meanwhile', async () => {
    vi.spyOn(location, 'reload').mockImplementation(() => void setTimeout(() => navigation.reload(), 5));
    const load = vi.fn<() => Promise<CustomElementConstructor>>().mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module')).mockResolvedValue(ReportsPage);
    const router = await start([{ path: '', component: HomePage }, { path: 'reports', load }]);
    vi.spyOn(location, 'href', 'get').mockReturnValue(`${ORIGIN}/reports`);
    const types: string[] = [];
    navigation.addEventListener('navigate', ({ navigationType }) => types.push(navigationType));

    await router.navigate('/reports');
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(types).toEqual(['push', 'reload']);
    expect(load).toHaveBeenCalledOnce();
    expect(router.path()).toBe('/');
    // the document did not leave after all: the router follows the navigations again
    expect(await router.navigate('/reports')).toBe('done');
  });

  it('shows the error page instead for the first URL and offline', async () => {
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => {});
    const error = new TypeError('Failed to fetch dynamically imported module');
    const router = await start([{ path: '', component: HomePage }, { path: 'reports', load: () => Promise.reject(error) }], '/reports');

    expect(router.error()).toBe(error);

    await router.navigate('/');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await router.navigate('/reports')).toBe('error');
    expect(router.error()).toBe(error);
    expect(assign).not.toHaveBeenCalled();
  });
});
