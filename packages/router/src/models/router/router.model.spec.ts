// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { isLinear } from '../../../../internals/src/testing/time-growth.testing';
import { FakeNavigation } from '../../testing';
import type { NavigationOutcome } from '../../types/navigation-outcome.type';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import type { RouteRecord } from '../route-record/route-record.model';
import { ELEMENTS, PENDING, RELOADS, Router, VIEWS } from './router.model';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}
class Layout extends HTMLElement {}

const ROUTES: readonly Route[] = [
  { path: '', component: HomePage },
  { path: 'users/:id', component: UserPage },
  { path: 'admin', component: Layout, children: [{ path: 'users/:id', component: UserPage }] },
  { path: 'group', children: [{ path: ':name', component: UserPage }] }
];

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param path - The path, query and fragment shown.
 * @param routes - The routes.
 * @param state - The state of the current entry.
 * @returns The router.
 */
async function start(path = '/', routes: readonly Route[] = ROUTES, state?: unknown): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path, state);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(routes));
  return inject(document, Router);
}

beforeAll(() => loadSignals());

afterEach(() => {
  vi.unstubAllGlobals();
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  document.head.replaceChildren();
});

describe('Router', () => {
  describe('start', () => {
    it('shows the current URL once started', async () => {
      const router = await start('/users/42?tab=posts&tab=likes&x=1#bio', ROUTES, { from: 'mail' });
      expect(router.url()).toBe('/users/42?tab=posts&tab=likes&x=1#bio');
      expect(router.path()).toBe('/users/42');
      expect(router.params()).toEqual({ id: '42' });
      expect(router.query()).toEqual({ tab: 'posts', x: '1' });
      expect(router.queryAll()).toEqual({ tab: ['posts', 'likes'], x: ['1'] });
      expect(router.hash()).toBe('bio');
      expect(router.data()).toEqual({ from: 'mail' });
      expect(router.matches()).toEqual([ROUTES[1]]);
      expect((router[VIEWS]() as RouteRecord[]).map(record => record.route)).toEqual([ROUTES[1]]);
      expect(router[RELOADS]()).toBe(0);
    });

    it('waits for the routes of the current URL to load', async () => {
      const route: Route = { path: 'lazy', load: () => Promise.resolve(UserPage) };
      const router = await start('/lazy', [route]);
      expect(router[VIEWS]()[0].component).toBe(UserPage);
    });

    it('starts once, following the navigations of the document', async () => {
      const router = await start('/users/1');
      expect(router.start()).toBeUndefined();
      await navigation.navigate(`${ORIGIN}/users/2`).finished;
      expect(router.params()).toEqual({ id: '2' });
    });

    it('throws in a browser without the Navigation API, and does nothing without a document', async () => {
      await provideRoot(provideRouter(ROUTES)).catch((error: unknown) => {
        expect(error).toBeInstanceOf(TypeError);
      });
      const router = inject(document, Router);
      expect(router.path()).toBe('/');
      expect(router.matches()).toEqual([]);
      expect(router[PENDING]()).toBe(true);
      expect(() => router.navigate('/users/1')).toThrow(TypeError);
      vi.stubGlobal('document', undefined);
      try {
        expect(router.start()).toBeUndefined();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('describes the URL of the document in a browser without the Navigation API, matching no route', async () => {
      const happyDOM = (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM;
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/`;
      document.head.append(base);
      happyDOM.setURL(`${ORIGIN}/app/users/5?tab=a#bio`);
      try {
        await expect(provideRoot(provideRouter(ROUTES))).rejects.toThrow(TypeError);
        const router = inject(document, Router);
        expect(router.url()).toBe('/users/5?tab=a#bio');
        expect(router.path()).toBe('/users/5');
        expect(router.query()).toEqual({ tab: 'a' });
        expect(router.hash()).toBe('bio');
        expect(router.matches()).toEqual([]);
        expect(router[PENDING]()).toBe(true);
        expect(router.href('admin')).toBe('/app/admin');
        expect(router.href('?tab=b')).toBe('/app/users/5?tab=b');
        expect(router.isActive('/users/5')).toBe(true);
        expect(router.isActive('/users')).toBe(true);
        expect(router.isActive('/users', { exact: true })).toBe(false);
        expect(() => router.navigate('/admin')).toThrow(TypeError);
        happyDOM.setURL(`${ORIGIN}/elsewhere`);
        expect(() => router.start()).toThrow(TypeError);
        expect(router.path()).toBe('/');
        expect(router.href('admin')).toBe('/app/admin');
      } finally {
        happyDOM.setURL(`${ORIGIN}/`);
      }
    });

    it('refuses a target out of the application, in navigate and in href', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/`;
      document.head.append(base);
      const router = await start('/app/');
      for (const target of ['https://evil.example/x', '\\\\evil.example', 'javascript:alert(1)', '../other']) {
        expect(() => router.href(target), target).toThrow(TypeError);
        expect(() => router.navigate(target), target).toThrow(TypeError);
      }
      expect(router.href('/users/1')).toBe('/app/users/1');
      expect(router.href('//evil.example')).toBe('/app/evil.example');
      expect(router.href('/\\evil.example')).toBe('/app/evil.example');
      expect(router.href('/users:42')).toBe('/app/users:42');
      expect(router.href('/a:b/c?d=1')).toBe('/app/a:b/c?d=1');
      expect(() => router.href('/..//evil.example')).toThrow(TypeError);
      expect(router.href('#top')).toBe('/app/#top');
      expect(await router.navigate('/users:42')).toBe('done');
      expect(router.path()).toBe('/users:42');
    });

    it('keeps on the site a link to a query or a fragment of a page whose path starts with //, as any path a visitor writes', async () => {
      const happyDOM = (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM;
      try {
        const router = await start('//evil.example/products?page=1', [{ path: '**', component: UserPage }]);

        for (const [href, expected] of [[router.href('?', { query: { page: 2 }, queryHandling: 'merge' }), '?page=2'], [router.href('#top'), '?page=1#top']]) {
          expect(new URL(href, ORIGIN).href).toBe(`${ORIGIN}//evil.example/products${expected}`);
        }

        // what an application writes into a link, or gives to `location.assign`
        expect(router.url()).toBe('/evil.example/products?page=1');
        expect(router.path()).toBe('/evil.example/products');
      } finally {
        happyDOM.setURL(`${ORIGIN}/`);
      }
    });

    it('resolves a target starting with ./ or ../ from the path shown, as the href of a link does, and refuses one climbing out of the application', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/`;
      document.head.append(base);
      const router = await start('/app/users/5?tab=a#bio');
      expect(router.href('./6')).toBe('/app/users/6');
      expect(router.href('../admin')).toBe('/app/admin');
      expect(router.href('..')).toBe('/app/');
      expect(router.href('.')).toBe('/app/users/');
      expect(router.href('../admin/logs?x=1#top')).toBe('/app/admin/logs?x=1#top');
      expect(router.href('./6', { queryHandling: 'preserve' })).toBe('/app/users/6?tab=a');
      expect(router.isActive('./5')).toBe(true);
      expect(router.isActive('./6')).toBe(false);
      expect(router.isActive('.')).toBe(true);
      expect(router.isActive('.', { exact: true })).toBe(false);
      expect(router.isActive('../users')).toBe(true);
      expect(router.href('.hidden')).toBe('/app/.hidden');
      expect(router.href('..more/x')).toBe('/app/..more/x');
      expect(() => router.href('../../other')).toThrow(TypeError);
      expect(() => router.navigate('../../other')).toThrow(TypeError);

      expect(await router.navigate('./6')).toBe('done');
      expect(router.path()).toBe('/users/6');
      expect(router.isActive('./6')).toBe(true);
      expect(await router.navigate('./6/edit')).toBe('done');
      expect(router.path()).toBe('/users/6/edit');
      expect(router.href('./posts')).toBe('/app/users/6/posts');
    });

    it('resolves a dot target from the base when the URL shown is the base without its slash, and compares it as the path is written', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/`;
      document.head.append(base);
      const router = await start('/app');

      expect(router.href('./users')).toBe('/app/users');
      expect(router.href('.')).toBe('/app/');
      expect(() => router.href('../other')).toThrow(TypeError);

      // `|` and `^`, which a browser encodes in the path where Node leaves them
      expect(await router.navigate('/a|b/c^d')).toBe('done');
      expect(router.path()).toBe('/a%7Cb/c%5Ed');
      expect(router.isActive('./c^d')).toBe(true);
      expect(router.isActive('../a|b')).toBe(true);
    });

    it('refuses a target whose path would be read as a host, at the root of the origin', async () => {
      const router = await start('/');
      for (const target of ['.//evil.example', 'a/..//evil.example']) {
        expect(() => router.href(target), target).toThrow(TypeError);
      }
    });

    it('takes the base of the document, its root included', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/index.html`;
      document.head.append(base);
      const router = await start('/app');
      expect(router.path()).toBe('/');
      expect(router.matches()).toEqual([ROUTES[0]]);
      expect(router.href('users/1')).toBe('/app/users/1');
      await router.navigate('/users/7');
      expect(navigation.currentEntry.url).toBe(`${ORIGIN}/app/users/7`);
      expect(router.url()).toBe('/users/7');
    });

    it('takes the root of the origin as the base without a <base href>, whatever the URL of the page', async () => {
      (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(`${ORIGIN}/users/8?tab=a`);
      try {
        const router = await start('/users/8?tab=a');
        expect(router.path()).toBe('/users/8');
        expect(router.href('admin')).toBe('/admin');
      } finally {
        (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(`${ORIGIN}/`);
      }
    });

    it('reads the path under the base whatever the spelling of the URL, its links keeping the one of the base', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/a%2Bb/日/`;
      document.head.append(base);
      const router = await start('/a+b/%e6%97%a5/users/1');
      expect(router.url()).toBe('/users/1');
      expect(router.params()).toEqual({ id: '1' });
      expect(router.href('/users/2')).toBe('/a%2Bb/%E6%97%A5/users/2');
    });

    it('shows no route for a current URL out of the base, as on the server', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/`;
      document.head.append(base);
      const router = await start('/elsewhere/users/1');
      expect(router.path()).toBe('/');
      expect(router.url()).toBe('/');
      expect(router.matches()).toEqual([]);
      expect(router.navigating()).toBeNull();
      const active = new Signal.Computed(() => router.isActive('/'));
      expect(active.get()).toBe(false);
      await router.navigate('/users/1');
      expect(active.get()).toBe(true);
    });
  });

  describe('navigate', () => {
    it('navigates to a path, keeping the values that did not change', async () => {
      const router = await start('/users/1?tab=a');
      const query = router.query();
      const matches = router.matches();
      expect(await router.navigate('/users/2?tab=a')).toBe('done');
      expect(router.params()).toEqual({ id: '2' });
      expect(router.query()).toBe(query);
      expect(router.matches()).toBe(matches);
      expect(navigation.history.map(entry => entry.url)).toEqual([`${ORIGIN}/users/1?tab=a`, `${ORIGIN}/users/2?tab=a`]);
    });

    it('makes an effect asking for it depend on nothing it reads, the navigation it starts included', async () => {
      const router = await start('/users/1');
      const page = new Signal.State(1);
      const outcomes: Promise<NavigationOutcome>[] = [];
      const asking = new Signal.Computed(() => void outcomes.push(router.navigate(`?page=${page.get()}`)));
      asking.get();
      asking.get();
      expect(await Promise.all(outcomes)).toEqual(['done']);
      await router.navigate('/users/2');
      asking.get();
      expect(router.url()).toBe('/users/2');
      page.set(2);
      asking.get();
      expect(await outcomes[1]).toBe('done');
      expect(outcomes).toHaveLength(2);
      expect(router.url()).toBe('/users/2?page=2');
    });

    it('notifies only what reads a value that changed', async () => {
      const router = await start('/users/1?tab=a');
      const params = new Signal.Computed(() => router.params());
      const query = new Signal.Computed(() => router.query());
      const notified: string[] = [];
      const watcher = new Signal.subtle.Watcher(() => notified.push('changed'));
      watcher.watch(params, query);
      params.get();
      query.get();
      await router.navigate('?tab=b');
      expect(params.get()).toEqual({ id: '1' });
      expect(query.get()).toEqual({ tab: 'b' });
      const before = params.get();
      await router.navigate('/users/1?tab=c');
      expect(params.get()).toBe(before);
      expect(notified.length).toBeGreaterThan(0);
      watcher.unwatch(params, query);
    });

    it('refuses the current URL unless forced, which creates the elements again', async () => {
      const router = await start('/users/1?tab=a#bio');
      expect(await router.navigate('users/1?tab=a#bio', { scroll: 'preserve' })).toBe('same-url');
      expect(await router.navigate('/users/1', { query: { tab: 'a' } })).toBe('done');
      expect(router.url()).toBe('/users/1?tab=a');
      expect(await router.navigate('/users/1', { query: { tab: 'a' } })).toBe('same-url');
      expect(await router.navigate('/users/1', { query: { tab: 'a' }, force: true })).toBe('done');
      expect(router[RELOADS]()).toBe(1);
      expect(navigation.history.length).toBe(2);
    });

    /**
     * Makes an entry for the URL shown as `history.pushState` and `history.replaceState` do.
     */
    const makeEntry = (navigationType: 'push' | 'replace', state?: unknown): NavigationResult =>
      navigation.dispatch(navigation.history[navigation.index].url, { navigationType, state, sameDocument: true });

    it('makes an effect changing the URL with the History API, or following a link, depend on nothing the router reads', async () => {
      const router = await start('/users/1');
      const tab = new Signal.State('a');
      // the browser calls the listener and the handlers of the navigation at once, inside the effect
      const filtering = new Signal.Computed(() => void navigation.dispatch(`${ORIGIN}/users/1?tab=${tab.get()}`, { navigationType: 'replace', sameDocument: true }));
      filtering.get();
      await new Promise(resolve => setTimeout(resolve));
      expect(router.url()).toBe('/users/1?tab=a');
      expect(Signal.subtle.introspectSources(filtering)).toEqual([tab]);

      const opening = new Signal.Computed(() => void makeEntry('push'));
      opening.get();
      expect(Signal.subtle.introspectSources(opening)).toEqual([]);
      await router.navigate('/users/2');
      filtering.get();
      expect(router.url()).toBe('/users/2');
    });

    it('leaves to a script the entry it makes for the URL shown, the page staying with its data', async () => {
      const router = await start('/');
      await router.navigate('/users/1#bio', { data: { from: 'list' } });
      const shown = router.matches();
      navigation.scrolls.length = 0;

      const pushed = makeEntry('push');
      expect(router.navigating()).toBeNull();
      await pushed.finished;
      expect(navigation.history.length).toBe(3);
      expect(navigation.intercepted).toMatchObject({ scroll: 'manual', focusReset: 'manual' });
      await makeEntry('replace').finished;
      expect(navigation.history.length).toBe(3);
      expect(navigation.scrolls).toEqual([]);
      expect(router.matches()).toBe(shown);
      expect(router.data()).toEqual({ from: 'list' });
      expect(navigation.history[2].state).toEqual({ from: 'list' });

      // back closes what the entry was made for, the page staying
      await navigation.traverse(1).finished;
      expect(router.url()).toBe('/users/1#bio');
      expect(router.data()).toEqual({ from: 'list' });
      expect(router[RELOADS]()).toBe(0);

      // the data the script gives, through the Navigation API
      await makeEntry('push', 'given').finished;
      expect(router.data()).toBe('given');

      // the menu opened by a click: WebKit says the user asked for its entry
      const dispatch = navigation.dispatchEvent.bind(navigation);
      vi.spyOn(navigation, 'dispatchEvent').mockImplementationOnce(event => dispatch(Object.assign(event, { userInitiated: true })));
      await makeEntry('push', 'clicked').finished;
      expect(navigation.history.length).toBe(4);
      expect(router.data()).toBe('clicked');

      // a link to the fragment shown is no such entry
      navigation.scrolls.length = 0;
      const { url } = navigation.history[navigation.index];
      await navigation.dispatch(url, { navigationType: 'replace', sourceElement: document.createElement('a') }).finished;
      expect(navigation.scrolls).toEqual([url]);
      expect(router.data()).toBeUndefined();
      await makeEntry('replace').finished;
      expect(navigation.history[navigation.index].state).toBeUndefined();
    });

    it('gives the data of the entry a move in the history goes to where its event does not, as in WebKit', async () => {
      const router = await start('/');
      await router.navigate('/users/1', { data: { from: 'list' } });
      await router.navigate('/');
      const dispatch = navigation.dispatchEvent.bind(navigation);
      vi.spyOn(navigation, 'dispatchEvent').mockImplementationOnce(event => {
        (event as NavigateEvent).destination.getState = () => undefined;
        return dispatch(event);
      });
      await navigation.traverse(1).finished;
      expect(router.path()).toBe('/users/1');
      expect(router.data()).toEqual({ from: 'list' });
    });

    it('takes the URL back to the entry a script made for the page shown', async () => {
      const router = await start('/users/1', [{ path: 'users/:id', component: UserPage }, { path: 'broken', load: () => Promise.reject(new Error('offline')) }]);
      await makeEntry('push').finished;
      await expect(router.navigate('/broken')).rejects.toThrow('offline');
      await new Promise(resolve => setTimeout(resolve));
      expect(navigation.index).toBe(1);
      expect(router.path()).toBe('/users/1');
    });

    it('refuses a link to the current URL, and follows a move in the history to it', async () => {
      const router = await start('/users/1');
      await router.navigate('/users/2');
      const link = navigation.dispatch(`${ORIGIN}/users/2`, { navigationType: 'push' });
      await expect(link.finished).rejects.toThrow('Prevented');
      navigation.history[0].url = `${ORIGIN}/users/2`;
      await navigation.traverse(0).finished;
      expect(router[RELOADS]()).toBe(0);
      expect(router.params()).toEqual({ id: '2' });
    });

    it('carries the data in the history entry, given again by a move in the history', async () => {
      const router = await start('/');
      await router.navigate('/users/1', { data: { from: 'list' } });
      expect(router.data()).toEqual({ from: 'list' });
      await router.navigate('/users/2');
      expect(router.data()).toBeUndefined();
      await navigation.traverse(1).finished;
      expect(router.data()).toEqual({ from: 'list' });
    });

    it('replaces the current entry when asked', async () => {
      const router = await start('/');
      await router.navigate('/users/1', { replace: true });
      expect(navigation.history.map(entry => entry.url)).toEqual([`${ORIGIN}/users/1`]);
    });

    it('handles the query: replace by default, merge and preserve', async () => {
      const router = await start('/users/1?a=1&b=2');
      expect(router.href('/users/2?c=3')).toBe('/users/2?c=3');
      expect(router.href('/users/2?b=3', { queryHandling: 'merge', query: { a: null, d: [4, true] } })).toBe('/users/2?b=3&d=4&d=true');
      expect(router.href('/users/2?c=3', { queryHandling: 'preserve', query: { e: 5 } })).toBe('/users/2?a=1&b=2');
      expect(await router.navigate('/users/1', { queryHandling: 'merge', query: { b: '2' } })).toBe('same-url');
      expect(await router.navigate('/users/1', { queryHandling: 'preserve' })).toBe('same-url');
    });

    it('resolves a query or a fragment against the current path', async () => {
      const router = await start('/users/1?a=1#top');
      expect(router.href('?b=2')).toBe('/users/1?b=2');
      expect(router.href('#bio')).toBe('/users/1?a=1#bio');
      await router.navigate('#bio');
      expect(router.hash()).toBe('bio');
      expect(router.params()).toEqual({ id: '1' });
    });

    it('cancels a navigation another one supersedes, never showing it', async () => {
      let resolve!: (component: CustomElementConstructor) => void;
      const routes: Route[] = [{ path: '', component: HomePage }, { path: 'slow', load: () => new Promise(r => resolve = r) }, { path: 'fast', component: UserPage }];
      const router = await start('/', routes);
      const slow = router.navigate('/slow');
      const fast = router.navigate('/fast');
      resolve(Layout);
      expect(await slow).toBe('cancelled');
      expect(await fast).toBe('done');
      expect(router.path()).toBe('/fast');
    });

    it('takes the URL back to the page shown when the browser shows again a document left while a lazy route loaded', async () => {
      const router = await start('/', [{ path: '', component: HomePage }, { path: 'slow', load: () => new Promise(() => {}) }]);
      void router.navigate('/slow');
      expect(router.navigating()?.path).toBe('/slow');
      // a link to another site, which aborts it: the document stays as it is on its entry, the other one having its own
      navigation.addEventListener('navigate', event => event.preventDefault(), { once: true });
      const left = navigation.dispatch('https://example.com/', { navigationType: 'push', canIntercept: false });
      await Promise.allSettled([left.committed, left.finished]);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(navigation.currentEntry?.url).toBe(`${ORIGIN}/slow`);
      dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(navigation.currentEntry?.url).toBe(`${ORIGIN}/slow`);

      dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      expect(router.navigating()).toBeNull();
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(navigation.currentEntry?.url).toBe(`${ORIGIN}/`);
      expect(router.path()).toBe('/');
    });

    it('goes to the root of an application served at http://localhost/ while the first URL loads', async () => {
      navigation = new FakeNavigation('http://localhost/slow');
      (globalThis as { navigation?: unknown }).navigation = navigation;
      vi.stubGlobal('location', new URL('http://localhost/slow'));
      const started = provideRoot(provideRouter([{ path: '', component: UserPage }, { path: 'slow', load: () => new Promise<never>(() => {}) }]));
      void started;
      await expect(inject(document, Router).navigate('/')).resolves.toBe('done');
      expect(navigation.currentEntry?.url).toBe('http://localhost/');
    });

    it('rejects with the error of the loading of a route', async () => {
      const error = new Error('offline');
      const router = await start('/', [{ path: 'broken', load: () => Promise.reject(error) }]);
      await expect(router.navigate('/broken')).rejects.toBe(error);
      expect(router.path()).toBe('/');
    });

    it('reports the error of the loading of the route of a link, which no promise tells, not the one of navigate()', async () => {
      const error = new Error('offline');
      const reported = vi.fn();
      vi.stubGlobal('reportError', reported);
      const router = await start('/', [{ path: 'broken', load: () => Promise.reject(error) }]);
      await expect(router.navigate('/broken')).rejects.toBe(error);
      expect(reported).not.toHaveBeenCalled();
      await expect(navigation.navigate(`${ORIGIN}/broken`).finished).rejects.toBe(error);
      expect(reported.mock.calls).toEqual([[error]]);
    });

    describe('whose page is never shown', () => {
      const error = new Error('no such file');
      let loaded: () => void;
      const LAZY: readonly Route[] = [
        ...ROUTES,
        { path: 'slow', load: () => new Promise(resolve => loaded = () => resolve(UserPage)) },
        { path: 'broken', load: () => Promise.reject(error) }
      ];

      /**
       * Waits for the promises and the tasks queued to run.
       */
      const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

      /**
       * The URLs of the history, the current one marked.
       */
      const entries = (): string[] => navigation.history.map(({ url }, index) => (index === navigation.index ? '> ' : '') + url.slice(ORIGIN.length));

      it('takes the URL back when a link to the page shown stops it, that link adding no entry', async () => {
        const router = await start('/users/1', LAZY);
        const outcome = router.navigate('/slow');
        expect(entries()).toEqual(['/users/1', '> /slow']);
        navigation.dispatch(`${ORIGIN}/users/1`, { navigationType: 'push' });
        expect(router.navigating()).toBeNull();
        await flush();
        expect(entries()).toEqual(['> /users/1', '/slow']);
        loaded();
        expect(await outcome).toBe('cancelled');
        expect(router.path()).toBe('/users/1');
      });

      it('takes the URL back when `navigate` to the page shown stops it, as a link does', async () => {
        const router = await start('/users/1', LAZY);
        const outcome = router.navigate('/slow');
        expect(await router.navigate('/users/1')).toBe('same-url');
        expect(router.navigating()).toBeNull();
        await flush();
        expect(entries()).toEqual(['> /users/1', '/slow']);
        loaded();
        expect(await outcome).toBe('cancelled');
        expect(router.path()).toBe('/users/1');
      });

      it('takes the URL back to one with a fragment, not gone to again with `scroll: preserve`', async () => {
        const router = await start('/users/1#bio', LAZY);
        const outcome = router.navigate('/slow');
        expect(await router.navigate('#bio', { scroll: 'preserve' })).toBe('same-url');
        await flush();
        expect(entries()).toEqual(['> /users/1#bio', '/slow']);
        expect(navigation.scrolls).toEqual([]);
        loaded();
        expect(await outcome).toBe('cancelled');
      });

      it('goes to the fragment of the page shown, for `navigate` and a link, as to any page', async () => {
        const router = await start('/users/1#bio', LAZY);
        const outcome = router.navigate('/slow');
        expect(await router.navigate('/users/1#bio', { data: 1 })).toBe('done');
        expect(await outcome).toBe('cancelled');
        expect(entries()).toEqual(['/users/1#bio', '/slow', '> /users/1#bio']);
        expect(router.data()).toBe(1);

        const again = router.navigate('/slow');
        await navigation.dispatch(`${ORIGIN}/users/1#bio`, { navigationType: 'push', sourceElement: document.createElement('a') }).finished;
        expect(await again).toBe('cancelled');
        expect(entries()).toEqual(['/users/1#bio', '/slow', '/users/1#bio', '/slow', '> /users/1#bio']);
        expect(navigation.scrolls).toEqual([`${ORIGIN}/users/1#bio`, `${ORIGIN}/users/1#bio`]);
        loaded();
      });

      it('takes the URL back when its routes cannot be loaded, once its promise is rejected', async () => {
        const router = await start('/users/1', LAZY);
        await expect(router.navigate('/broken')).rejects.toBe(error);
        await flush();
        expect(entries()).toEqual(['> /users/1', '/broken']);
        expect(navigation.intercepted).toEqual({ focusReset: 'manual', scroll: 'manual' });
        // forward, then taken back again
        await navigation.traverse(1).finished!.catch(() => undefined);
        await flush();
        expect(entries()).toEqual(['> /users/1', '/broken']);
        expect(router.path()).toBe('/users/1');
        expect(router.navigating()).toBeNull();
      });

      it('replaces the entry it replaced with the URL and the data of the page shown', async () => {
        const router = await start('/users/1', LAZY, { from: 'mail' });
        await expect(router.navigate('/broken', { replace: true })).rejects.toBe(error);
        await flush();
        expect(entries()).toEqual(['> /users/1']);
        expect(navigation.currentEntry.getState()).toEqual({ from: 'mail' });
      });

      it('leaves the URL to a navigation begun meanwhile', async () => {
        const router = await start('/users/1', LAZY);
        await router.navigate('/broken').catch(() => undefined);
        const outcome = router.navigate('/slow');
        await flush();
        expect(entries()).toEqual(['/users/1', '/broken', '> /slow']);
        loaded();
        expect(await outcome).toBe('done');
        expect(router.path()).toBe('/slow');
      });

      it('takes the URL back when the browser aborts it with no other navigation', async () => {
        const router = await start('/users/1', LAZY);
        const outcome = router.navigate('/slow');
        (navigation as unknown as { _running: AbortController })._running.abort(new DOMException('Aborted', 'AbortError'));
        loaded();
        expect(await outcome).toBe('cancelled');
        await flush();
        await flush();
        expect(entries()).toEqual(['> /users/1', '/slow']);
      });

      it('leaves the URL as it is while the browser loads another document', async () => {
        const router = await start('/users/1', LAZY);
        const outcome = router.navigate('/slow');
        const leaving = navigation.navigate('https://elsewhere.example/');
        const traversals = vi.spyOn(navigation, 'traverseTo');
        loaded();
        expect(await outcome).toBe('cancelled');
        await leaving.finished;
        await flush();
        expect(traversals).not.toHaveBeenCalled();
        expect(router.path()).toBe('/users/1');
      });

      describe('and which a link the browser loads ends, maybe a file leaving the document where it is', () => {
        /**
         * Follows links to files, which add no entry.
         */
        const download = (times = 1): void => {
          for (let i = 0; i < times; i++) {
            const { index } = navigation;
            const kept = [...navigation.history];
            navigation.dispatch(`${ORIGIN}/report.pdf`, { navigationType: 'push', canIntercept: false });
            navigation.history.splice(0, Infinity, ...kept);
            navigation.index = index;
          }
        };

        beforeEach(() => {
          // as a browser, which tells the Navigation API about the entry replaced
          vi.spyOn(history, 'replaceState').mockImplementation((_state, _title, url) => void navigation.dispatch(String(url), { navigationType: 'replace' }));
        });

        it.each([1, 2])('gives its entry the URL and the data of the page shown, without a move that would stop a document (%i links)', async times => {
          const router = await start('/users/1', LAZY);
          await router.navigate('/users/2', { data: { from: 'list' } });
          const outcome = router.navigate('/slow', { data: 'slow' });
          const moves = [vi.spyOn(navigation, 'traverseTo'), vi.spyOn(navigation, 'navigate')];
          download(times);
          loaded();
          expect(await outcome).toBe('cancelled');
          await flush();
          await flush();
          expect(entries()).toEqual(['/users/1', '/users/2', '> /users/2']);
          expect(navigation.currentEntry.getState()).toEqual({ from: 'list' });
          expect(moves.flatMap(move => move.mock.calls)).toEqual([]);
          expect(router.data()).toEqual({ from: 'list' });
          // the navigations after it are the router's
          expect(await router.navigate('/users/3')).toBe('done');
          expect(entries()).toEqual(['/users/1', '/users/2', '/users/2', '> /users/3']);
        });
      });

      it.each([
        ['a download', `${ORIGIN}/report.pdf`, ''],
        ['a link to another application', 'mailto:help@example.com', null]
      ])('takes the URL back when %s stops it, the document staying', async (_what, url, downloadRequest) => {
        const router = await start('/users/1', LAZY);
        const outcome = router.navigate('/slow');
        navigation.dispatch(url, { navigationType: 'push', downloadRequest, canIntercept: false });
        // the entry of a document, which neither loads
        navigation.history.pop();
        navigation.index--;
        loaded();
        expect(await outcome).toBe('cancelled');
        await flush();
        await flush();
        expect(entries()).toEqual(['> /users/1', '/slow']);
      });

      it('leaves the URL as it is once disposed', async () => {
        const router = await start('/users/1', LAZY);
        await router.navigate('/broken').catch(() => undefined);
        disposeProviders(document);
        await flush();
        expect(entries()).toEqual(['/users/1', '> /broken']);
      });

      it('takes the URL back to the first one once its page is shown', async () => {
        navigation = new FakeNavigation(`${ORIGIN}/slow`);
        (globalThis as { navigation?: unknown }).navigation = navigation;
        const started = provideRoot(provideRouter(LAZY));
        const first = loaded;
        await inject(document, Router).navigate('/broken').catch(() => undefined);
        await flush();
        expect(entries()).toEqual(['/slow', '> /broken']);
        first();
        await started;
        await flush();
        expect(entries()).toEqual(['> /slow', '/broken']);
      });
    });

    it('lets the browser run the navigations it cannot intercept, downloads, forms and those out of the application', async () => {
      const router = await start('/');
      const base = document.createElement('base');
      base.href = `${ORIGIN}/`;
      document.head.append(base);
      for (const init of [{ canIntercept: false }, { downloadRequest: 'file.txt' }, { formData: new FormData() }]) {
        await navigation.dispatch(`${ORIGIN}/users/9`, { navigationType: 'push', ...init }).finished;
      }

      await navigation.dispatch('https://elsewhere.example/users/9', { navigationType: 'push' }).finished;
      expect(router.path()).toBe('/');
    });

    it('follows the navigations no more once disposed', async () => {
      const router = await start('/');
      router[ELEMENTS].set({} as RouteRecord, document.createElement('div'));
      router[Symbol.dispose]();
      router[Symbol.dispose]();
      expect(router[ELEMENTS].size).toBe(0);
      await navigation.navigate(`${ORIGIN}/users/3`).finished;
      expect(router.path()).toBe('/');
    });
  });

  it('matches a route showing no element, the outlet of its depth showing its nested route', async () => {
    const router = await start('/group/a');
    expect(router.matches().map(route => route.path)).toEqual(['group', ':name']);
    expect((router[VIEWS]() as RouteRecord[]).map(record => record.route.path)).toEqual([':name']);
  });

  it('matches the nested routes', async () => {
    const router = await start('/admin/users/5');
    expect(router[VIEWS]().map(record => record.component)).toEqual([Layout, UserPage]);
    expect(router.params()).toEqual({ id: '5' });
  });

  describe('href', () => {
    it('reads the state only for a target or a query relative to the current URL', async () => {
      const router = await start('/users/1?tab=a');
      const runs = { path: 0, query: 0, merged: 0 };
      // watched, as the binding of a link is: a computation nothing watches is computed again once any state changed
      const other = new Signal.State(0);
      const path = new Signal.Computed(() => (other.get(), runs.path++, router.href('/admin', { query: { q: 1 } })));
      const query = new Signal.Computed(() => (runs.query++, router.href('?page=2')));
      const merged = new Signal.Computed(() => (runs.merged++, router.href('/admin', { queryHandling: 'merge' })));
      const kept = new Signal.Computed(() => router.href('/admin', { queryHandling: 'preserve' }));
      new Signal.subtle.Watcher(() => undefined).watch(path, query, merged);
      expect([path.get(), query.get(), merged.get(), kept.get()]).toEqual(['/admin?q=1', '/users/1?page=2', '/admin?tab=a', '/admin?tab=a']);
      await router.navigate('/users/2?tab=b');
      expect([path.get(), query.get(), merged.get(), kept.get()]).toEqual(['/admin?q=1', '/users/2?page=2', '/admin?tab=b', '/admin?tab=b']);
      expect(runs).toEqual({ path: 1, query: 2, merged: 2 });
    });
  });

  describe('refresh and cancel', () => {
    it('have nothing to load nor to stop without guards', async () => {
      const router = await start('/admin');
      expect(await router.refresh()).toBe('done');
      expect(router.cancel()).toBe(false);
    });
  });

  describe('isActive', () => {
    it('tells the current path and the paths holding it, the query and the fragment ignored', async () => {
      const router = await start('/admin/users/5?tab=a');
      expect(router.isActive('/admin/users/5')).toBe(true);
      expect(router.isActive('admin/users/5/?x=1#top', { exact: true })).toBe(true);
      expect(router.isActive('/admin')).toBe(true);
      expect(router.isActive('/admin', { exact: true })).toBe(false);
      expect(router.isActive('/')).toBe(true);
      expect(router.isActive('/', { exact: true })).toBe(false);
      expect(router.isActive('/adm')).toBe(false);
      expect(router.isActive('/users')).toBe(false);
      expect(router.isActive('///admin///')).toBe(true);
      expect(router.isActive('////')).toBe(true);
    });

    it('tells a target written with the characters the browser encodes in a path', async () => {
      const router = await start('/admin/%C3%BCber%20uns/5');
      expect(router.isActive('/admin/über uns')).toBe(true);
      expect(router.isActive('/admin/%C3%BCber%20uns/5', { exact: true })).toBe(true);
      expect(router.isActive('/admin/uber uns')).toBe(false);
    });

    it('tells a target whatever the valid spelling of the URL', async () => {
      const router = await start('/admin/%c3%bcber/a%2Bb/%40me');
      expect(router.path()).toBe('/admin/%C3%BCber/a+b/@me');
      expect(router.url()).toBe('/admin/%C3%BCber/a+b/@me');
      expect(router.isActive('/admin/über/a+b/@me', { exact: true })).toBe(true);
      expect(router.isActive(`/admin/über/a+b/${encodeURIComponent('@me')}`, { exact: true })).toBe(true);
    });

    it('gives back a value written in a path with encodeURIComponent(), which written as it is changes the path', async () => {
      const router = await start('/');
      for (const value of ['a/b', 'C#', 'what?', '100%', '%2F', 'è bello', '../admin']) {
        await router.navigate(`/users/${encodeURIComponent(value)}`);
        expect(router.params()).toEqual({ id: value });
      }

      await router.navigate('/users/C#');
      expect(router.params()).toEqual({ id: 'C' });
      await router.navigate('/users/a/b');
      expect(router.params()).not.toHaveProperty('id');
      await router.navigate(`/users/${encodeURIComponent('..')}`);
      expect(router.path()).toBe('/');
    });

    it('reads the path as a browser writes it where Node leaves a character as it is', async () => {
      const router = await start('/admin/a^b|c');
      expect(router.path()).toBe('/admin/a%5Eb%7Cc');
      expect(router.isActive('/admin/a^b|c', { exact: true })).toBe(true);
    });

    it('takes a time growing with the length of a target full of slashes, not with its square', async () => {
      const router = await start('/admin/users/5');
      const isActive = (length: number): boolean => router.isActive(`a${'/'.repeat(length)}b`);
      expect(isActive(200_000)).toBe(false);
      expect(isLinear(isActive, 25_000)).toBe(true);
    });

    it('runs again the computations reading it when the path changes', async () => {
      const router = await start('/');
      const active = new Signal.Computed(() => router.isActive('/users'));
      expect(active.get()).toBe(false);
      await router.navigate('/users/1');
      expect(active.get()).toBe(true);
    });
  });
});
