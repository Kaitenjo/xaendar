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

  it('finds the data of every entry again in Firefox, which keeps only what `updateCurrentEntry` wrote', async () => {
    const { promise } = Promise.withResolvers<CustomElementConstructor>();
    const router = await start([
      { path: 'users/:id', component: UserPage },
      { path: 'broken', load: () => Promise.reject(new Error('offline')) },
      { path: 'lazy', load: () => promise }
    ]);
    const kept = new Map<string, unknown>();
    const write = navigation.updateCurrentEntry.bind(navigation);
    vi.spyOn(navigation, 'updateCurrentEntry').mockImplementation(options => {
      kept.set(navigation.currentEntry.id, options.state);
      write(options);
    });
    const entries = (): unknown[] => navigation.entries().map(({ url, id }) => [url!.slice(ORIGIN.length), kept.get(id)]);

    await router.navigate('/users/1', { data: { from: 'list' } });
    await router.navigate('/users/2', { data: { from: 'search' } });
    await router.navigate('/users/3', { data: { from: 'mail' }, replace: true });
    await router.navigate('/users/4');
    expect(entries()).toEqual([['/', undefined], ['/users/1', { from: 'list' }], ['/users/3', { from: 'mail' }], ['/users/4', undefined]]);

    // the entry of a page that cannot load takes the URL and the data of the one shown
    await navigation.traverse(2).finished;
    await expect(router.navigate('/broken', { replace: true })).rejects.toThrow('offline');
    await flush();
    expect(entries()[2]).toEqual(['/users/3', { from: 'mail' }]);

    // the one a script makes for the page shown has its data, unless the script gives others
    navigation.dispatch(`${ORIGIN}/users/3`, { navigationType: 'push', sameDocument: true });
    await flush();
    expect(entries()[3]).toEqual(['/users/3', { from: 'mail' }]);
    navigation.dispatch(`${ORIGIN}/users/3`, { navigationType: 'push', sameDocument: true, state: 'menu' });
    await flush();
    expect(entries()[4]).toEqual(['/users/3', 'menu']);
    expect(router.data()).toBe('menu');

    // reloaded while the class of the page loads
    void router.navigate('/lazy', { data: 'lazy' });
    expect(entries()[5]).toEqual(['/lazy', 'lazy']);
  });

  it('writes the data given with the reload, which every browser forgets with the document', async () => {
    const router = await start([{ path: 'users/:id', component: UserPage }]);
    const written = vi.spyOn(navigation, 'updateCurrentEntry');
    navigation.reload();
    expect(written).not.toHaveBeenCalled();
    navigation.reload({ state: 'first' });
    expect(written).toHaveBeenLastCalledWith({ state: 'first' });

    await router.navigate('/users/1', { data: { from: 'list' } });
    navigation.reload({ state: { from: 'search' } });
    expect(written).toHaveBeenLastCalledWith({ state: { from: 'search' } });
  });

  it('leaves the entry of a navigation begun as another one makes its own, by a listener of `currententrychange`, with its data', async () => {
    const router = await start([{ path: 'users/:id', component: UserPage }]);
    /**
     * Navigates once the next entry is made, before the handler of its navigation.
     */
    const supersede = (target: string, data?: unknown): void => {
      const { history } = navigation;
      const splice = history.splice.bind(history);
      vi.spyOn(history, 'splice').mockImplementationOnce((start, count, ...made) => {
        const removed = splice(start, count, ...made);
        void router.navigate(target, { data });
        return removed;
      });
    };
    const entries = (): unknown[] => navigation.history.map(({ url, state }) => [url.slice(ORIGIN.length), state]);

    supersede('/users/2');
    void router.navigate('/users/1', { data: 'one' });
    await flush();
    expect(router.data()).toBeUndefined();
    expect(entries()).toEqual([['/', undefined], ['/users/1', 'one'], ['/users/2', undefined]]);

    supersede('/users/4', 'four');
    void router.navigate('/users/3', { data: 'three' });
    await flush();
    expect(router.data()).toBe('four');
    expect(entries().slice(3)).toEqual([['/users/3', 'three'], ['/users/4', 'four']]);

    // the entry a script makes for the page shown
    supersede('/users/5');
    navigation.dispatch(`${ORIGIN}/users/4`, { navigationType: 'push', sameDocument: true });
    await flush();
    expect(router.data()).toBeUndefined();
    expect(entries().slice(5)).toEqual([['/users/4', undefined], ['/users/5', undefined]]);
  });

  it('takes no data from the event of a fragment or of the History API, where Firefox and WebKit tell others than the ones of the entry', async () => {
    const seen: unknown[] = [];
    const router = await start([{ path: 'users/:id', component: UserPage, canActivate: [({ data }) => (seen.push(data), true)] }]);
    const dispatch = navigation.dispatchEvent.bind(navigation);
    /**
     * Makes the next event tell data its entry does not get.
     */
    const tell = (state: unknown): void => void vi.spyOn(navigation, 'dispatchEvent').mockImplementationOnce(event => {
      (event as NavigateEvent).destination.getState = () => state;
      return dispatch(event);
    });

    await router.navigate('/users/1', { data: { from: 'list' } });
    tell({ from: 'list' });
    await navigation.dispatch(`${ORIGIN}/users/1#bio`, { navigationType: 'push', sourceElement: document.createElement('a') }).finished;
    expect([router.url(), router.data(), navigation.currentEntry.getState()]).toEqual(['/users/1#bio', undefined, undefined]);

    for (const [path, state] of [['/users/2', null], ['/users/3', { menu: true }]] as const) {
      tell(state);
      await navigation.dispatch(ORIGIN + path, { navigationType: 'push', sameDocument: true }).finished;
      expect([router.url(), router.data(), navigation.currentEntry.getState()]).toEqual([path, undefined, undefined]);
    }

    expect(seen).toEqual([{ from: 'list' }, undefined, undefined]);

    // the ones `navigate` gives with a fragment are its own
    await router.navigate('#top', { data: 'given' });
    expect([router.url(), router.data()]).toEqual(['/users/3#top', 'given']);
  });

  it('writes nothing once disposed, while the URL goes back to the one of the page shown', async () => {
    const router = await start([{ path: 'users/:id', component: UserPage }, { path: 'broken', load: () => Promise.reject(new Error('offline')) }]);
    await router.navigate('/users/1', { data: { from: 'list' } });
    await expect(router.navigate('/broken', { replace: true })).rejects.toThrow('offline');
    const navigate = navigation.navigate.bind(navigation);
    const taken = vi.spyOn(navigation, 'navigate').mockImplementation((url, options) => {
      const result = navigate(url, options);
      disposeProviders(document);
      return result;
    });
    const written = vi.spyOn(navigation, 'updateCurrentEntry');
    await flush();
    await flush();
    expect(taken).toHaveBeenCalledOnce();
    expect(written).not.toHaveBeenCalled();
  });
});
