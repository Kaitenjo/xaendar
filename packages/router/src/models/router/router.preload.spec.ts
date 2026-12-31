// @vitest-environment happy-dom
import { DIToken, disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { FakeNavigation } from '../../testing';
import type { GuardContext } from '../../types/guard.type';
import type { Preload } from '../../types/preload.type';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { Router } from './router.model';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}

const API = new DIToken<{ user(id: string): Promise<string> }>('API');

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param routes - The routes.
 * @param path - The path, query and fragment shown.
 * @returns The router.
 */
async function start(routes: readonly Route[], path = '/'): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot([{ token: API, value: { user: id => Promise.resolve(`user ${id}`) } }, ...provideRouter(routes, withPreloads())]);
  return inject(document, Router);
}

/**
 * The paths of the history entries.
 *
 * @returns The paths, with their query and fragment.
 */
function entries(): string[] {
  return navigation.history.map(entry => entry.url.slice(ORIGIN.length));
}

/**
 * Waits for the promises and the tasks queued to run.
 *
 * @returns A promise fulfilled once they ran.
 */
function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * A promise settled from the outside.
 *
 * @returns The promise and what settles it.
 */
function deferred<Value>(): { promise: Promise<Value>; resolve: (value: Value) => void; reject: (error: unknown) => void } {
  let resolve!: (value: Value) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Value>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeAll(() => {
  loadSignals();
  customElements.define('preload-home-page', HomePage);
  customElements.define('preload-user-page', UserPage);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.unstubAllGlobals();
});

describe('Router preload', () => {
  it('shows a route once its values are loaded, the previous one shown meanwhile', async () => {
    const user = deferred<string>();
    const router = await start([{ path: '', component: HomePage }, { path: 'users/:id', component: UserPage, preload: { user: () => user.promise } }]);
    const outcome = router.navigate('/users/1');
    await flush();
    expect(router.path()).toBe('/');
    expect(entries()).toEqual(['/']);
    user.resolve('Ada');
    expect(await outcome).toBe('done');
    expect(router.path()).toBe('/users/1');
    expect(router.preloaded()).toEqual({ user: 'Ada' });
    expect(entries()).toEqual(['/', '/users/1']);
  });

  it('shows at once a route whose values are given at once', async () => {
    const router = await start([{ path: '', component: HomePage }, { path: 'users/:id', component: UserPage, preload: { id: ({ params }) => params.id } }]);
    const dispatch = vi.spyOn(navigation, 'dispatch');
    expect(await router.navigate('/users/7')).toBe('done');
    expect(dispatch).toHaveBeenCalledOnce();
    expect(router.preloaded()).toEqual({ id: '7' });
  });

  it('calls a preload with the navigation and the means to inject, after the guards', async () => {
    const calls: string[] = [];
    let context!: GuardContext;
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'users/:id', component: UserPage, canActivate: [() => (calls.push('guard'), true)], preload: {
        user: given => (calls.push('preload'), context = given, given.inject(API).user(given.params.id))
      } }
    ];
    const router = await start(routes);
    await router.navigate('/users/1?tab=a', { data: 'd' });
    expect(calls).toEqual(['guard', 'preload']);
    expect(context).toMatchObject({ url: '/users/1?tab=a', params: { id: '1' }, query: { tab: 'a' }, data: 'd', route: routes[1], navigationType: 'push' });
    expect(router.preloaded()).toEqual({ user: 'user 1' });
  });

  it('runs every preload of a navigation at once, the innermost route winning for a key', async () => {
    const started: string[] = [];
    const slow = deferred<string>();
    const preload = (name: string, value: Promise<string> | string): Preload => () => (started.push(name), value);
    const routes: Route[] = [
      { path: 'org/:org', preload: { org: preload('org', slow.promise), title: preload('outer', 'outer') }, children: [
        { path: 'users/:id', component: UserPage, preload: { title: preload('inner', Promise.resolve('inner')) } }
      ] },
      { path: '', component: HomePage }
    ];
    const router = await start(routes);
    const outcome = router.navigate('/org/a/users/1');
    await flush();
    expect(started).toEqual(['org', 'outer', 'inner']);
    slow.resolve('A');
    await outcome;
    expect(router.preloaded()).toEqual({ org: 'A', title: 'inner' });
  });

  it('keeps the values for a change of the query or of the fragment, and of the routes whose own parameters stay', async () => {
    const outer = vi.fn<Preload>(({ params }) => `org ${params.org}`);
    const inner = vi.fn<Preload>(({ params }) => `page ${params.page}`);
    const routes: Route[] = [
      { path: 'org/:org', preload: { org: outer }, children: [
        { path: 'a', component: UserPage },
        { path: 'b/:page', component: HomePage, preload: { page: inner } }
      ] }
    ];
    const router = await start(routes, '/org/x/a');
    const values = router.preloaded();
    await router.navigate('?tab=1');
    await router.navigate('#top');
    expect(router.preloaded()).toBe(values);
    await router.navigate('/org/x/b/1');
    expect(router.preloaded()).toEqual({ org: 'org x', page: 'page 1' });
    expect(outer).toHaveBeenCalledOnce();
    await router.navigate('/org/x/b/2');
    expect(router.preloaded()).toEqual({ org: 'org x', page: 'page 2' });
    expect(outer).toHaveBeenCalledOnce();
    expect(inner).toHaveBeenCalledTimes(2);
    await router.navigate('/org/y/b/2');
    expect(router.preloaded()).toEqual({ org: 'org y', page: 'page 2' });
    expect(outer).toHaveBeenCalledTimes(2);
    expect(inner).toHaveBeenCalledTimes(3);
  });

  it('runs the preloads again with force and on a reload, notifying only when a value changed', async () => {
    let count = 0;
    const router = await start([{ path: 'users/:id', component: UserPage, preload: { same: () => 'same', count: async () => ++count } }], '/users/1');
    const notified = vi.fn();
    const preloaded = new Signal.Computed(() => router.preloaded().same);
    const watcher = new Signal.subtle.Watcher(notified);
    watcher.watch(preloaded);
    preloaded.get();
    await router.navigate('/users/1', { force: true });
    navigation.reload();
    await flush();
    expect(router.preloaded()).toEqual({ same: 'same', count: 3 });
    expect(preloaded.get()).toBe('same');
    watcher.unwatch(preloaded);
  });

  it('keeps no value of the routes left, and gives none for a route without preload', async () => {
    const router = await start([{ path: 'users/:id', component: UserPage, preload: { user: () => 'u' } }, { path: '', component: HomePage }], '/users/1');
    expect(router.preloaded()).toEqual({ user: 'u' });
    await router.navigate('/');
    expect(router.preloaded()).toEqual({});
  });

  it('preloads the target of a redirect only, and nothing for a route refused', async () => {
    const refused = vi.fn<Preload>(() => 'never');
    const redirected = vi.fn<Preload>(() => 'never');
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'old', component: UserPage, canActivate: [() => '/new'], preload: { value: redirected } },
      { path: 'new', component: UserPage, preload: { value: () => 'new' } },
      { path: 'private', component: UserPage, canActivate: [async () => false], preload: { value: refused } }
    ];
    const router = await start(routes);
    expect(await router.navigate('/old')).toBe('redirected');
    expect(router.preloaded()).toEqual({ value: 'new' });
    expect(await router.navigate('/private')).toBe('blocked');
    expect(redirected).not.toHaveBeenCalled();
    expect(refused).not.toHaveBeenCalled();
  });

  describe('errors', () => {
    it('rejects the navigation with what a preload throws, the URL and the page kept', async () => {
      const error = new Error('down');
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'now', component: UserPage, preload: { value: () => { throw error; } } },
        { path: 'later', component: UserPage, preload: { value: () => Promise.reject(error) } }
      ];
      const router = await start(routes);
      await expect(router.navigate('/now')).rejects.toBe(error);
      await expect(router.navigate('/later')).rejects.toBe(error);
      expect(router.path()).toBe('/');
      expect(entries()).toEqual(['/']);
    });

    it('reports what the preload of a link throws, and takes back a move in the history', async () => {
      const error = new Error('down');
      const reportError = vi.fn();
      vi.stubGlobal('reportError', reportError);
      let fail = false;
      const routes: Route[] = [
        { path: '', component: HomePage, preload: { value: async () => { if (fail) { throw error; } return 'home'; } } },
        { path: 'users/:id', component: UserPage }
      ];
      const router = await start(routes);
      await router.navigate('/users/1');
      fail = true;
      navigation.dispatch(`${ORIGIN}/`, { navigationType: 'push' });
      await flush();
      navigation.traverse(0);
      await flush();
      expect(reportError).toHaveBeenNthCalledWith(1, error);
      expect(reportError).toHaveBeenNthCalledWith(2, error);
      expect(router.path()).toBe('/users/1');
      expect(navigation.index).toBe(1);
    });

    it('rejects the start of the root with what the preload of the first URL throws', async () => {
      const error = new Error('down');
      await expect(start([{ path: '', component: HomePage, preload: { value: async () => { throw error; } } }])).rejects.toBe(error);
    });
  });

  it('ignores the values of a navigation another one supersedes, its signal aborted', async () => {
    const slow = deferred<string>();
    let signal!: AbortSignal;
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'slow', component: UserPage, preload: { value: context => (signal = context.signal, slow.promise) } },
      { path: 'fast', component: UserPage, preload: { value: () => 'fast' } }
    ];
    const router = await start(routes);
    const first = router.navigate('/slow');
    const second = router.navigate('/fast');
    expect(signal.aborted).toBe(true);
    slow.resolve('slow');
    expect(await first).toBe('cancelled');
    expect(await second).toBe('done');
    expect(router.preloaded()).toEqual({ value: 'fast' });
  });

  it('preloads the values of the first URL before the root starts', async () => {
    const router = await start([{ path: 'users/:id', component: UserPage, preload: { user: ({ inject: given, params }) => given(API).user(params.id) } }], '/users/3');
    expect(router.preloaded()).toEqual({ user: 'user 3' });
  });

  describe('preloadOn', () => {
    it('runs the preloads of a route again when a key of the query it names changes, its guards never called again', async () => {
      const calls: string[] = [];
      const routes: Route[] = [{
        path: 'products',
        component: UserPage,
        canMatch: [() => (calls.push('match'), true)],
        canActivate: [() => (calls.push('activate'), true)],
        canDeactivate: [() => (calls.push('deactivate'), true)],
        preload: { page: ({ query }) => (calls.push('preload'), query.page ?? '1') },
        preloadOn: ['page', 'tag']
      }];
      const router = await start(routes, '/products');
      expect(calls).toEqual(['match', 'activate', 'preload']);
      const dispatch = vi.spyOn(navigation, 'dispatch');
      expect(await router.navigate('/products?page=2')).toBe('done');
      expect(dispatch).toHaveBeenCalledOnce();
      expect(router.preloaded()).toEqual({ page: '2' });
      expect(await router.navigate('/products?page=2&sort=price')).toBe('done');
      expect(await router.navigate('/products?page=2&sort=price#top')).toBe('done');
      expect(await router.navigate('/products?sort=price&page=2')).toBe('done');
      expect(calls).toEqual(['match', 'activate', 'preload', 'preload']);
      for (const search of ['?page=2&tag=a', '?page=2&tag=a&tag=b', '?page=2&tag=b&tag=a', '?page=2&tag=b%00a', '?page=2&tag=', '?page=2', '?page=']) {
        await router.navigate(`/products${search}`);
      }

      expect(calls).toEqual(['match', 'activate', ...Array<string>(9).fill('preload')]);
      expect(router.preloaded()).toEqual({ page: '' });
    });

    it('runs them again for any change of the query with true, never for the fragment', async () => {
      const load = vi.fn(({ url }: GuardContext) => url);
      const router = await start([{ path: 'search', component: UserPage, preload: { url: load }, preloadOn: true }], '/search');
      await router.navigate('/search?q=a');
      await router.navigate('/search?q=a#results');
      await router.navigate('/search?q=a&x=1');
      expect(load).toHaveBeenCalledTimes(3);
      expect(router.preloaded()).toEqual({ url: '/search?q=a&x=1' });
    });

    it('keeps the values of the other routes, and names nothing for a route without preload', async () => {
      const team = vi.fn(() => ({}));
      const list = vi.fn(({ query }: GuardContext) => query.page);
      const routes: Route[] = [{
        path: 'teams/:id',
        component: HomePage,
        preload: { team },
        children: [
          { path: 'members', component: UserPage, preload: { list }, preloadOn: ['page'] },
          { path: 'about', component: UserPage, preloadOn: true }
        ]
      }];
      const router = await start(routes, '/teams/1/members');
      const kept = router.preloaded().team;
      await router.navigate('/teams/1/members?page=2');
      expect(router.preloaded()).toEqual({ team: kept, list: '2' });
      expect(router.preloaded().team).toBe(kept);
      expect(team).toHaveBeenCalledOnce();
      await router.navigate('/teams/1/about?page=2');
      await router.navigate('/teams/1/about?page=3');
      expect(team).toHaveBeenCalledOnce();
      expect(list).toHaveBeenCalledTimes(2);
    });

    it('runs the preloads of a route kept when the path changes below it with the query it names', async () => {
      const team = vi.fn(({ query }: GuardContext) => query.year);
      const routes: Route[] = [{
        path: 'teams',
        component: HomePage,
        preload: { team },
        preloadOn: ['year'],
        children: [{ path: 'a', component: UserPage }, { path: 'b', component: UserPage }]
      }];
      const router = await start(routes, '/teams/a?year=1');
      await router.navigate('/teams/b?year=1');
      expect(team).toHaveBeenCalledOnce();
      await router.navigate('/teams/a?year=2');
      expect(team).toHaveBeenCalledTimes(2);
      expect(router.preloaded()).toEqual({ team: '2' });
    });

    it('refuses the navigation when one of them throws, the page and its values kept', async () => {
      const error = new Error('down');
      const page: Preload<string> = ({ query }) => {
        if (query.page === '2') {
          throw error;
        }

        return 'first';
      };
      const router = await start([{ path: 'products', component: UserPage, preload: { page }, preloadOn: ['page'] }], '/products');
      await expect(router.navigate('/products?page=2')).rejects.toBe(error);
      expect(router.query()).toEqual({});
      expect(router.preloaded()).toEqual({ page: 'first' });
    });

    it('holds the navigation while they load, a later one superseding it, and loads again going back', async () => {
      const pages = new Map<string, ReturnType<typeof deferred<string>>>();
      const page: Preload<string> = ({ query }) => {
        const loading = deferred<string>();
        pages.set(query.page ?? '1', loading);
        return loading.promise;
      };
      const starting = start([{ path: 'products', component: UserPage, preload: { page }, preloadOn: ['page'] }], '/products');
      await flush();
      pages.get('1')!.resolve('first');
      const router = await starting;
      const second = router.navigate('/products?page=2');
      await flush();
      expect(router.navigating()?.path).toBe('/products');
      expect(router.navigating()?.url).toContain('?page=2');
      expect(router.query()).toEqual({});
      const third = router.navigate('/products?page=3');
      expect(await second).toBe('cancelled');
      await flush();
      pages.get('3')!.resolve('third');
      expect(await third).toBe('done');
      expect(router.preloaded()).toEqual({ page: 'third' });
      expect(entries()).toEqual(['/products', '/products?page=3']);
      navigation.traverse(0);
      await flush();
      pages.get('1')!.resolve('first again');
      await flush();
      expect(router.query()).toEqual({});
      expect(router.preloaded()).toEqual({ page: 'first again' });
    });
  });

  describe('refresh', () => {
    it('makes an effect asking for it depend on nothing it reads, what a preload reads included', async () => {
      const preloaded = new Signal.State(1);
      const router = await start([{ path: '', component: HomePage, preload: { value: () => preloaded.get() } }, { path: 'other', component: UserPage }]);
      const outcomes: unknown[] = [];
      const asking = new Signal.Computed(() => void outcomes.push(router.refresh()));
      asking.get();
      asking.get();
      expect(await Promise.all(outcomes)).toEqual(['done']);
      preloaded.set(2);
      await router.navigate('/other');
      asking.get();
      expect(outcomes).toHaveLength(1);
    });

    it('runs the preloads of the routes shown again, their elements kept and no guard called', async () => {
      const calls: string[] = [];
      let count = 0;
      const routes: Route[] = [{
        path: 'users/:id',
        component: UserPage,
        title: ({ preloaded }) => `User ${String(preloaded.count)}`,
        canActivate: [() => (calls.push('activate'), true)],
        canDeactivate: [() => (calls.push('deactivate'), true)],
        preload: { count: ({ navigationType, params }) => (calls.push(`${navigationType} ${params.id}`), ++count) }
      }];
      const router = await start(routes, '/users/1?tab=a');
      const { reloads } = router as unknown as { reloads?: number };
      expect(await router.refresh()).toBe('done');
      expect(calls).toEqual(['activate', 'initial 1', 'reload 1']);
      expect(router.preloaded()).toEqual({ count: 2 });
      expect(router.url()).toBe('/users/1?tab=a');
      expect(document.title).toBe('User 2');
      expect(reloads).toBeUndefined();
      expect(entries()).toEqual(['/users/1?tab=a']);
    });

    it('waits for the values, telling the navigation in progress, and keeps the page when one throws', async () => {
      const loading = [deferred<string>(), deferred<string>(), deferred<string>()];
      let index = 0;
      const starting = start([{ path: '', component: HomePage, preload: { value: () => loading[index++].promise } }]);
      await flush();
      loading[0].resolve('first');
      const router = await starting;
      const refreshed = router.refresh();
      expect(router.navigating()?.navigationType).toBe('reload');
      loading[1].resolve('second');
      expect(await refreshed).toBe('done');
      expect(router.navigating()).toBeNull();
      expect(router.preloaded()).toEqual({ value: 'second' });
      const failing = router.refresh();
      const error = new Error('down');
      loading[2].reject(error);
      await expect(failing).rejects.toBe(error);
      expect(router.preloaded()).toEqual({ value: 'second' });
      expect(router.navigating()).toBeNull();
    });

    it('is cancelled by a navigation, by another refresh and by cancel', async () => {
      const late = deferred<string>();
      const never = late.promise;
      let wait = false;
      const routes: Route[] = [{ path: '', component: HomePage, preload: { value: () => wait ? never : 'now' } }, { path: 'other', component: UserPage }];
      const router = await start(routes);
      wait = true;
      const first = router.refresh();
      const second = router.refresh();
      expect(await first).toBe('cancelled');
      expect(router.cancel()).toBe(true);
      expect(await second).toBe('cancelled');
      expect(router.cancel()).toBe(false);
      const third = router.refresh();
      expect(await router.navigate('/other')).toBe('done');
      expect(await third).toBe('cancelled');
      expect(router.path()).toBe('/other');
      late.resolve('late');
      await flush();
      expect(router.preloaded()).toEqual({});
    });

    it('takes back the move in the history whose guarding it ends, whether its values come at once or later', async () => {
      const values: unknown[] = [1, 2, new Promise(resolve => setTimeout(resolve, 5, 3))];
      const routes: Route[] = [{ path: '', component: HomePage, canActivate: [() => new Promise(() => undefined)] }, { path: 'other', component: UserPage, preload: { value: () => values.shift() } }];
      const router = await start(routes, '/other');
      navigation.history.unshift({ url: `${ORIGIN}/`, state: undefined, key: 'home' });
      navigation.index = 1;
      for (const value of [2, 3]) {
        navigation.traverse(0);
        await flush();
        expect(navigation.index).toBe(0);
        const refreshed = router.refresh();
        await flush();
        expect(navigation.index).toBe(1);
        expect(await refreshed).toBe('done');
        expect(router.preloaded()).toEqual({ value });
        expect(router.path()).toBe('/other');
        expect(router.navigating()).toBeNull();
      }
    });

    it('is cancelled by the page of a navigation whose routes were loading, which it leaves alone', async () => {
      const value = deferred<number>();
      const values: unknown[] = [1, value.promise];
      const page = deferred<typeof UserPage>();
      const router = await start([{ path: '', component: HomePage, preload: { value: () => values.shift() } }, { path: 'lazy', load: () => page.promise }]);
      const outcome = router.navigate('/lazy');
      const refreshed = router.refresh();
      await flush();
      expect(entries()).toEqual(['/', '/lazy']);
      expect(navigation.index).toBe(1);
      page.resolve(UserPage);
      expect(await outcome).toBe('done');
      value.resolve(2);
      expect(await refreshed).toBe('cancelled');
      expect(router.path()).toBe('/lazy');
      expect(router.preloaded()).toEqual({});
    });

    it('leaves a page loading the navigation in progress, which the page shown and a file still stop', async () => {
      const page = deferred<typeof UserPage>();
      const router = await start([{ path: '', component: HomePage, preload: { value: () => Promise.resolve(1) } }, { path: 'lazy', load: () => page.promise }]);
      const stopped = router.navigate('/lazy');
      // the second one ends the first, not the loading
      const outcomes = [router.refresh(), router.refresh()];
      expect(router.navigating()).toMatchObject({ path: '/lazy', navigationType: 'push' });
      expect(await Promise.all(outcomes)).toEqual(['cancelled', 'done']);
      expect(router.navigating()?.path).toBe('/lazy');
      expect(await router.navigate('/')).toBe('same-url');
      expect(await stopped).toBe('cancelled');
      await flush();
      expect(navigation.index).toBe(0);

      const left = router.navigate('/lazy');
      expect(await router.refresh()).toBe('done');
      // a download leaves the document on the entry of the page never shown, which takes the URL of the one shown
      const replaced = vi.spyOn(history, 'replaceState').mockReturnValue();
      navigation.addEventListener('navigate', event => event.preventDefault(), { once: true });
      navigation.dispatch('https://example.com/file', { navigationType: 'push', canIntercept: false }).finished?.catch(() => undefined);
      expect(await left).toBe('cancelled');
      expect(router.navigating()).toBeNull();
      page.resolve(UserPage);
      await flush();
      await flush();
      expect(replaced).toHaveBeenCalledWith(null, '', `${ORIGIN}/`);
      expect(router.path()).toBe('/');
    });

    it.each([['ended', 0], ['in progress', 50]])('leaves the URL to a page loading, taken back when it cannot be loaded, the refresh %s', async (_when, time) => {
      const values: unknown[] = [1, time ? new Promise(resolve => setTimeout(resolve, time, 2)) : 2];
      const page = deferred<typeof UserPage>();
      const router = await start([{ path: '', component: HomePage, preload: { value: () => values.shift() } }, { path: 'lazy', load: () => page.promise }]);
      const outcome = router.navigate('/lazy').catch((error: unknown) => error);
      const refreshed = router.refresh();
      await flush();
      await flush();
      expect(navigation.index).toBe(1);
      const error = new Error('no such file');
      page.reject(error);
      expect(await outcome).toBe(error);
      await flush();
      expect(navigation.index).toBe(0);
      expect(await refreshed).toBe('done');
      expect(router.preloaded()).toEqual({ value: 2 });
      expect(router.path()).toBe('/');
    });

    it('rejects with what a preload throws at once, and loads nothing before the router starts or on an error page', async () => {
      const error = new Error('now');
      let fail = false;
      const router = await start([{ path: '', component: HomePage, preload: { value: () => {
        if (fail) {
          throw error;
        }

        return 1;
      } } }]);
      fail = true;
      await expect(router.refresh()).rejects.toBe(error);
      disposeProviders(document);
      expect(await router.refresh()).toBe('done');
    });

    it('loads nothing while an error page is shown', async () => {
      const value = vi.fn(() => {
        throw new Error('down');
      });
      const router = await start([{ path: '', component: HomePage, errorComponent: UserPage, preload: { value } }]);
      expect(router.error()).toBeInstanceOf(Error);
      expect(await router.refresh()).toBe('done');
      expect(value).toHaveBeenCalledOnce();
      expect(router.error()).toBeInstanceOf(Error);
    });
  });

  describe('cancel', () => {
    it('makes an effect asking for it depend on nothing it reads, the next navigations going on', async () => {
      const value = deferred<number>();
      const router = await start([{ path: '', component: HomePage }, { path: 'slow', component: UserPage, preload: { value: () => value.promise } }]);
      const stopped = router.navigate('/slow');
      const asking = new Signal.Computed(() => router.cancel());
      expect(asking.get()).toBe(true);
      expect(await stopped).toBe('cancelled');
      const outcome = router.navigate('/slow');
      asking.get();
      value.resolve(1);
      expect(await outcome).toBe('done');
    });

    it('stops the navigation whose preloads run, the page shown staying', async () => {
      const routes: Route[] = [{ path: '', component: HomePage }, { path: 'slow', component: UserPage, preload: { value: () => new Promise(() => {}) } }];
      const router = await start(routes);
      expect(router.cancel()).toBe(false);
      const outcome = router.navigate('/slow');
      await flush();
      expect(router.navigating()?.path).toBe('/slow');
      expect(router.cancel()).toBe(true);
      expect(await outcome).toBe('cancelled');
      expect(router.navigating()).toBeNull();
      expect(router.path()).toBe('/');
      expect(entries()).toEqual(['/']);
    });

    it('goes with a navigation to the page shown, which stops the one to another page only', async () => {
      const value = deferred<number>();
      const routes: Route[] = [{ path: '', component: HomePage, preloadOn: true, preload: { page: ({ query }) => query['page'] ? new Promise(() => {}) : value.promise } }];
      const starting = start(routes);
      value.resolve(1);
      const router = await starting;
      const outcome = router.navigate('?page=5');
      expect(await router.navigate('?')).toBe('same-url');
      expect(await outcome).toBe('cancelled');
      expect(router.navigating()).toBeNull();
      expect(entries()).toEqual(['/']);

      const refreshed = router.refresh();
      expect(await router.navigate('/')).toBe('same-url');
      expect(await refreshed).toBe('done');
      const forced = router.navigate('/', { force: true });
      expect(await router.navigate('/')).toBe('same-url');
      expect(await forced).toBe('done');
    });

    it('takes back a move in the history the browser made already', async () => {
      let wait = false;
      const routes: Route[] = [{ path: '', component: HomePage, preload: { value: () => wait ? new Promise(() => {}) : 1 } }, { path: 'other', component: UserPage }];
      const router = await start(routes);
      await router.navigate('/other');
      wait = true;
      navigation.traverse(0);
      await flush();
      expect(navigation.currentEntry.url).toBe(`${ORIGIN}/`);
      expect(router.cancel()).toBe(true);
      await flush();
      expect(navigation.currentEntry.url).toBe(`${ORIGIN}/other`);
      expect(router.path()).toBe('/other');
    });

    it('never stops the first URL', async () => {
      const value = deferred<number>();
      const starting = start([{ path: '', component: HomePage, preload: { value: () => value.promise } }]);
      await flush();
      const router = inject(document, Router);
      expect(router.cancel()).toBe(false);
      value.resolve(1);
      await starting;
      expect(router.preloaded()).toEqual({ value: 1 });
    });
  });
});
