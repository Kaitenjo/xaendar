// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { withGuards } from '../../features/guards/guards.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { FakeNavigation } from '../../testing';
import type { CanActivate, CanDeactivate } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { RELOADS, Router } from './router.model';

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}

const ORIGIN = location.origin;

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing `/`.
 *
 * @param routes - The routes besides the one of `/`.
 * @returns The router.
 */
async function start(routes: readonly Route[]): Promise<Router> {
  navigation = new FakeNavigation(`${ORIGIN}/`);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter([{ path: '', component: HomePage }, ...routes], withGuards(), withPreloads()));
  return inject(document, Router);
}

/**
 * Waits for the promises and the tasks queued to run.
 *
 * @returns A promise fulfilled once they ran.
 */
function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

beforeAll(() => loadSignals());

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
});

describe('Router and the reload of the document', () => {
  it('leaves it to the browser, asking no guard, with guards and without', async () => {
    const activate = vi.fn<CanActivate>(() => true);
    const deactivate = vi.fn<CanDeactivate>(() => false);
    const user = vi.fn(() => 'ada');
    for (const route of [{ path: 'users/:id', component: UserPage }, { path: 'users/:id', component: UserPage, canActivate: [activate], canDeactivate: [deactivate], preload: { user } }]) {
      const router = await start([route]);
      await router.navigate('/users/1');
      navigation.intercepted = undefined;
      activate.mockClear();
      user.mockClear();
      const prevented = vi.fn();
      navigation.addEventListener('navigate', event => prevented(event.defaultPrevented));

      navigation.reload();
      await flush();

      expect(navigation.intercepted).toBeUndefined();
      expect(prevented).toHaveBeenCalledExactlyOnceWith(false);
      expect([activate, deactivate, user].map(({ mock }) => mock.calls.length)).toEqual([0, 0, 0]);
      expect([router.path(), router[RELOADS](), router.navigating()]).toEqual(['/users/1', 0, null]);
      disposeProviders(document);
      resetRoot();
    }
  });

  it('ends the navigation its guards hold, which never shows, the router going on when the reload is refused', async () => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    const router = await start([{ path: 'admin', component: UserPage, canActivate: [() => promise] }, { path: 'about', component: UserPage }]);
    const outcome = router.navigate('/admin');
    expect(router.navigating()?.path).toBe('/admin');

    navigation.reload();
    expect(router.navigating()).toBeNull();
    expect(await outcome).toBe('cancelled');
    resolve(true);
    await flush();
    expect([router.path(), navigation.currentEntry!.url]).toEqual(['/', `${ORIGIN}/`]);

    // a `beforeunload` listener of the application kept the document
    expect(await router.navigate('/about')).toBe('done');
    expect(router.path()).toBe('/about');
  });

  it('loads the page whose class was loading, leaving its URL to the entry', async () => {
    const { promise, resolve } = Promise.withResolvers<CustomElementConstructor>();
    const router = await start([{ path: 'lazy', load: () => promise }]);
    const replaced = vi.spyOn(history, 'replaceState');
    const outcome = router.navigate('/lazy');
    expect(navigation.currentEntry!.url).toBe(`${ORIGIN}/lazy`);

    navigation.reload();
    expect(router.navigating()).toBeNull();
    resolve(UserPage);
    expect(await outcome).toBe('cancelled');
    await flush();
    expect(router.path()).toBe('/');
    expect(navigation.currentEntry!.url).toBe(`${ORIGIN}/lazy`);
    expect(replaced).not.toHaveBeenCalled();

    // refused, the page asked for again shows
    expect(await router.navigate('/lazy')).toBe('done');
    expect(router.path()).toBe('/lazy');
  });

  it('cancels the refresh running', async () => {
    const { promise } = Promise.withResolvers<string>();
    let value: string | Promise<string> = 'ada';
    const router = await start([{ path: 'users/:id', component: UserPage, preload: { user: () => value } }]);
    await router.navigate('/users/1');
    value = promise;
    const refreshed = router.refresh();
    expect(router.navigating()?.navigationType).toBe('reload');

    navigation.reload();
    expect(await refreshed).toBe('cancelled');
    expect([router.navigating(), router.preloaded().user]).toEqual([null, 'ada']);
  });

  it('keeps the data of the entry in Firefox, whose event gives none, and the ones asked with the reload', async () => {
    const router = await start([{ path: 'users/:id', component: UserPage }]);
    await router.navigate('/users/1', { data: { from: 'list' } });
    const { url } = navigation.currentEntry!;
    const written = vi.spyOn(navigation, 'updateCurrentEntry');

    navigation.dispatch(url!, { navigationType: 'reload' });
    expect(written).toHaveBeenLastCalledWith({ state: { from: 'list' } });

    navigation.reload({ state: { from: 'search' } });
    expect(written).toHaveBeenLastCalledWith({ state: { from: 'search' } });

    written.mockClear();
    await router.navigate('/users/2');
    navigation.reload();
    expect(written).not.toHaveBeenCalled();
  });
});
