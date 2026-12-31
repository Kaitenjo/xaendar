// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { FakeNavigation } from '../../testing';
import type { PendingNavigation } from '../../types/pending-navigation.type';
import type { Route } from '../../types/route.type';
import { withGuards } from '../../features/guards/guards.feature';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { Router } from './router.model';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL, without awaiting its start.
 *
 * @param routes - The routes.
 * @param path - The path shown.
 * @returns The router and the promise of its start.
 */
function begin(routes: readonly Route[], path = '/'): { router: Router; started: Promise<void> } {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  const started = provideRoot(provideRouter(routes, withGuards()));
  return { router: inject(document, Router), started };
}

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param routes - The routes.
 * @param path - The path shown.
 * @returns The router.
 */
async function start(routes: readonly Route[], path = '/'): Promise<Router> {
  const { router, started } = begin(routes, path);
  await started;
  return router;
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

/**
 * What a navigation in progress tells, for comparisons.
 *
 * @param path - Its path.
 * @param navigationType - Its type.
 * @returns The navigation in progress.
 */
const pending = (path: string, navigationType: PendingNavigation['navigationType']): PendingNavigation => ({ url: ORIGIN + path, path, navigationType });

beforeAll(() => {
  loadSignals();
  customElements.define('navigating-home-page', HomePage);
  customElements.define('navigating-user-page', UserPage);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
});

describe('Router navigating', () => {
  it('tells the lazy loading of the first URL, then nothing', async () => {
    const load = deferred<CustomElementConstructor>();
    const { router, started } = begin([{ path: 'users/:id', load: () => load.promise }], '/users/1');
    expect(router.navigating()).toEqual(pending('/users/1', 'initial'));
    load.resolve(UserPage);
    await started;
    expect(router.navigating()).toBeNull();
  });

  it('never shows the first URL once another navigation was shown while its class loaded', async () => {
    const load = deferred<CustomElementConstructor>();
    const { router, started } = begin([{ path: '', component: HomePage }, { path: 'users/:id', load: () => load.promise }], '/users/1');
    expect(await router.navigate('/')).toBe('done');
    load.resolve(UserPage);
    await started;
    await flush();
    expect(router.path()).toBe('/');
    expect(navigation.currentEntry.url).toBe(`${ORIGIN}/`);
  });

  it('never shows the first URL while another navigation still loads its class', async () => {
    const first = deferred<CustomElementConstructor>();
    const second = deferred<CustomElementConstructor>();
    const { router, started } = begin([{ path: '', load: () => second.promise }, { path: 'users/:id', load: () => first.promise }], '/users/1');
    const done = router.navigate('/');
    first.resolve(UserPage);
    await flush();
    expect(router.matches()).toEqual([]);
    expect(router.navigating()).toEqual(pending('/', 'push'));
    second.resolve(HomePage);
    expect(await done).toBe('done');
    await started;
    expect(router.path()).toBe('/');
  });

  it('shows the first URL, taking the address back to it, once the class of another navigation cannot load', async () => {
    const first = deferred<CustomElementConstructor>();
    const second = deferred<CustomElementConstructor>();
    const { router, started } = begin([{ path: '', load: () => second.promise }, { path: 'users/:id', load: () => first.promise }], '/users/1');
    const failed = expect(router.navigate('/')).rejects.toThrow('chunk');
    first.resolve(UserPage);
    await flush();
    second.reject(new Error('chunk'));
    await failed;
    await started;
    await flush();
    expect(router.path()).toBe('/users/1');
    expect(router.params()).toEqual({ id: '1' });
    expect(router.navigating()).toBeNull();
    expect(navigation.currentEntry.url).toBe(`${ORIGIN}/users/1`);
  });

  it('shows the first URL at once when a link asks for another document while the class of another navigation loads', async () => {
    const { router, started } = begin([{ path: '', load: () => new Promise(() => {}) }, { path: 'users/:id', component: UserPage }], '/users/1');
    const done = router.navigate('/');
    await flush();
    expect(router.navigating()).toEqual(pending('/', 'push'));
    navigation.dispatch('https://example.com/file', { navigationType: 'push', canIntercept: false, sourceElement: document.createElement('a') });
    await started;
    expect(await done).toBe('cancelled');
    expect(router.path()).toBe('/users/1');
    expect(router.matches()).toHaveLength(1);
    expect(router.navigating()).toBeNull();
  });

  it('has no active target until the first page is shown, which runs again what reads it, at the root too', async () => {
    for (const url of ['/', '/users/1']) {
      const load = deferred<CustomElementConstructor>();
      const { router, started } = begin([{ path: '', load: () => load.promise }, { path: 'users/:id', load: () => load.promise }], url);
      const root = new Signal.Computed(() => router.isActive('/', { exact: true }));
      const users = new Signal.Computed(() => router.isActive('/users'));
      expect([root.get(), users.get(), router.isActive('/')]).toEqual([false, false, false]);
      load.resolve(class extends HomePage {});
      await started;
      expect([root.get(), users.get(), router.isActive('/')]).toEqual([url === '/', url !== '/', true]);
      disposeProviders(document);
      resetRoot();
    }
  });

  it('replaces the entry of a page still loading when its link is followed again, where WebKit would add one', async () => {
    const load = deferred<CustomElementConstructor>();
    const { router, started } = begin([{ path: '', component: HomePage }, { path: 'users/:id', load: () => load.promise }], '/');
    await started;
    for (let click = 0; click < 2; click++) {
      navigation.dispatch(`${ORIGIN}/users/1`, { navigationType: 'push', sourceElement: document.createElement('a') });
    }

    load.resolve(UserPage);
    await flush();
    expect(router.path()).toBe('/users/1');
    expect(navigation.history.map(({ url }) => url)).toEqual([`${ORIGIN}/`, `${ORIGIN}/users/1`]);
  });

  it('never shows the first URL once the router is disposed while its class loaded', async () => {
    const load = deferred<CustomElementConstructor>();
    const { router, started } = begin([{ path: 'users/:id', load: () => load.promise }], '/users/1');
    router[Symbol.dispose]();
    load.resolve(UserPage);
    await started;
    expect(router.matches()).toEqual([]);
  });

  it('tells a navigation while its classes load, without guards', async () => {
    const load = deferred<CustomElementConstructor>();
    const router = await start([{ path: '', component: HomePage }, { path: 'users/:id', load: () => load.promise }]);
    const done = router.navigate('/users/1');
    expect(router.navigating()).toEqual(pending('/users/1', 'push'));
    load.resolve(UserPage);
    await done;
    expect(router.navigating()).toBeNull();
  });

  it('tells a guarded navigation until its page shows, issued again without a change', async () => {
    const guard = deferred<boolean>();
    const router = await start([{ path: '', component: HomePage }, { path: 'users/:id', component: UserPage, canActivate: [() => guard.promise] }]);
    const seen: (PendingNavigation | null)[] = [];
    const watcher = new Signal.subtle.Watcher(() => undefined);
    const computed = new Signal.Computed(() => seen.push(router.navigating()));
    watcher.watch(computed);
    computed.get();
    const done = router.navigate('/users/1', { replace: true });
    computed.get();
    guard.resolve(true);
    await done;
    computed.get();
    expect(seen).toEqual([null, pending('/users/1', 'replace'), null]);
    watcher.unwatch(computed);
  });

  it('ends when the guards refuse or throw, and when superseded', async () => {
    const guard = deferred<boolean>();
    const failing = deferred<boolean>();
    const router = await start([
      { path: '', component: HomePage },
      { path: 'a', component: UserPage, canActivate: [() => guard.promise] },
      { path: 'b', component: UserPage, canActivate: [() => failing.promise] },
      { path: 'c', component: UserPage, canActivate: [() => new Promise<boolean>(() => undefined)] }
    ]);
    const refused = router.navigate('/a');
    guard.resolve(false);
    await expect(refused).resolves.toBe('blocked');
    expect(router.navigating()).toBeNull();
    const failed = router.navigate('/b');
    failing.reject(new Error('boom'));
    await expect(failed).rejects.toThrow('boom');
    expect(router.navigating()).toBeNull();
    const superseded = router.navigate('/c');
    expect(router.navigating()).toEqual(pending('/c', 'push'));
    await router.navigate('/', { force: true });
    await expect(superseded).resolves.toBe('cancelled');
    expect(router.navigating()).toBeNull();
  });

  it('ends a navigation superseded by one the router leaves to the browser', async () => {
    const router = await start([{ path: '', component: HomePage }, { path: 'c', component: UserPage, canActivate: [() => new Promise<boolean>(() => undefined)] }]);
    void router.navigate('/c');
    navigation.navigate('https://elsewhere.example/');
    await flush();
    expect(router.navigating()).toBeNull();
  });

  it('tells a move in the history guarded in place until shown, refused or redirected', async () => {
    const guard = deferred<boolean | string>();
    let answer = (): Promise<boolean | string> => guard.promise;
    const router = await start([
      { path: '', component: HomePage },
      { path: 'a', component: UserPage, canActivate: [() => answer()] },
      { path: 'b', component: UserPage }
    ]);
    answer = () => Promise.resolve(true);
    await router.navigate('/a');
    await router.navigate('/b');
    answer = () => guard.promise;
    void navigation.traverse(1).finished!.catch(() => undefined);
    expect(router.navigating()).toEqual(pending('/a', 'traverse'));
    guard.resolve('/');
    await flush();
    await flush();
    expect(router.navigating()).toBeNull();
    expect(router.path()).toBe('/');
  });

  it('starts a query from the navigation in progress on the path shown, any other target from the page shown', async () => {
    const load = deferred<CustomElementConstructor>();
    const guard = deferred<boolean>();
    const routes: Route[] = [
      { path: 'users', load: () => load.promise },
      { path: 'teams', component: UserPage, canActivate: [() => guard.promise] }
    ];
    // the first URL still loading: the one of the document
    const { router, started } = begin(routes, '/users?a=1');
    const first = router.navigate('?b=2', { queryHandling: 'merge' });
    expect(router.navigating()!.url).toBe(`${ORIGIN}/users?a=1&b=2`);
    const second = router.navigate('#top', { query: { c: 3 }, queryHandling: 'preserve' });
    expect(router.navigating()!.url).toBe(`${ORIGIN}/users?a=1&b=2#top`);
    const third = router.navigate('/users', { query: { c: 3 } });
    expect(router.navigating()!.url).toBe(`${ORIGIN}/users?c=3`);
    load.resolve(UserPage);
    await started;
    expect(await Promise.all([first, second, third])).toEqual(['cancelled', 'cancelled', 'done']);

    // a navigation to another page gives nothing to the page shown
    const leaving = router.navigate('/teams?d=4');
    expect(await router.navigate('?b=2', { queryHandling: 'merge' })).toBe('done');
    expect(await leaving).toBe('cancelled');
    expect(router.url()).toBe('/users?c=3&b=2');
  });

  it('starts a relative target from the URL of the document until a page is shown, loading or failed', async () => {
    const load = deferred<CustomElementConstructor>();
    const { router, started } = begin([{ path: 'users/:id', load: () => load.promise }], '/users/1?a=1');
    const page = new Signal.Computed(() => router.href('./2', { query: { b: 2 }, queryHandling: 'merge' }));
    expect(page.get()).toBe('/users/2?a=1&b=2');
    expect(router.href('#top', { queryHandling: 'preserve' })).toBe('/users/1?a=1#top');

    load.reject(new Error('offline'));
    await expect(started).rejects.toThrow('offline');
    expect(router.navigating()).toBeNull();
    expect(page.get()).toBe('/users/2?a=1&b=2');
    // asked of the document it is on, the page fails again: the tab never leaves the application
    await expect(router.navigate('?b=2', { queryHandling: 'merge' })).rejects.toThrow('offline');
    expect(navigation.history.map(({ url }) => url)).toEqual([`${ORIGIN}/users/1?a=1`, `${ORIGIN}/users/1?a=1&b=2`]);
  });

  it('tells nothing for the current URL, and nothing once disposed', async () => {
    const router = await start([{ path: '', component: HomePage }, { path: 'c', component: UserPage, canActivate: [() => new Promise<boolean>(() => undefined)] }]);
    await router.navigate('/');
    expect(router.navigating()).toBeNull();
    void router.navigate('/c');
    router[Symbol.dispose]();
    expect(router.navigating()).toBeNull();
  });

  it('keeps the type of a redirected first URL', async () => {
    const router = await start([{ path: '', component: HomePage }, { path: 'old', redirectTo: '/' }], '/old');
    expect(router.navigating()).toBeNull();
    expect(router.path()).toBe('/');
  });
});
