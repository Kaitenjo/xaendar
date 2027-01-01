// @vitest-environment happy-dom
import { DIToken, disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withGuards } from '../../features/guards/guards.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { FakeNavigation } from '../../testing';
import type { CanActivate, CanDeactivate, CanMatch, GuardContext, GuardResult } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import type { RouteRecord } from '../route-record/route-record.model';
import { ELEMENTS, RELOADS, REVERT, Router, VIEWS } from './router.model';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}
class AdminPage extends HTMLElement {}

const AUTH = new DIToken<{ logged: boolean }>('AUTH');

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param routes - The routes.
 * @param path - The path, query and fragment shown.
 * @param state - The state of the current entry.
 * @param feature - The feature its routes need.
 * @returns The router.
 */
async function start(routes: readonly Route[], path = '/', state?: unknown, feature = withGuards()): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path, state);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot([{ token: AUTH, value: { logged: false } }, ...provideRouter(routes, feature)]);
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
 * Follows a link, as a click does.
 *
 * @param path - The path, query and fragment of its `href`.
 * @returns The promises of the navigation.
 */
function follow(path: string): NavigationResult {
  return navigation.dispatch(ORIGIN + path, { navigationType: 'push' });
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
  customElements.define('guard-home-page', HomePage);
  customElements.define('guard-user-page', UserPage);
  customElements.define('guard-admin-page', AdminPage);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Router guards', () => {
  describe('canActivate', () => {
    it('lets a navigation go at once when every guard answers true at once', async () => {
      const guard = vi.fn<CanActivate>(() => true);
      const router = await start([{ path: '', component: HomePage }, { path: 'users/:id', component: UserPage, canActivate: [guard, () => true] }]);
      expect(await router.navigate('/users/1')).toBe('done');
      expect(router.path()).toBe('/users/1');
      expect(entries()).toEqual(['/', '/users/1']);
      expect(guard).toHaveBeenCalledOnce();
    });

    it('calls a guard with the navigation, the route and the means to inject', async () => {
      let context!: GuardContext;
      const routes: Route[] = [
        { path: 'users/:id', component: UserPage },
        { path: 'admin/:section', component: AdminPage, canActivate: [given => (context = given, true)] }
      ];
      const router = await start(routes, '/users/1?tab=a#bio');
      await router.navigate('/admin/logs?x=1&x=2#top', { data: { from: 'menu' } });
      expect(context).toMatchObject({
        url: '/admin/logs?x=1&x=2#top',
        path: '/admin/logs',
        params: { section: 'logs' },
        query: { x: '1' },
        data: { from: 'menu' },
        from: { url: '/users/1?tab=a#bio', path: '/users/1', params: { id: '1' } },
        navigationType: 'push',
        route: routes[1]
      });
      expect(context.signal.aborted).toBe(false);
      expect(context.inject(AUTH)).toEqual({ logged: false });
      expect(context.inject(new DIToken('MISSING'), { optional: true })).toBeUndefined();
      const received: { readonly optional?: boolean } = { optional: true };
      // @ts-expect-error a condition: undefined where nobody gives it
      const conditional: string = context.inject(new DIToken<string>('MISSING'), received);
      expect(conditional).toBeUndefined();
    });

    it('refuses a navigation a guard answers false to, at once or later', async () => {
      const later = deferred<GuardResult>();
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'now', component: UserPage, canActivate: [() => false] },
        { path: 'later', component: UserPage, canActivate: [() => later.promise] }
      ];
      const router = await start(routes);
      expect(await router.navigate('/now')).toBe('blocked');
      const outcome = router.navigate('/later');
      later.resolve(false);
      expect(await outcome).toBe('blocked');
      expect(router.path()).toBe('/');
      expect(entries()).toEqual(['/']);
    });

    it('prevents a link a guard refuses, the URL never changing', async () => {
      const later = deferred<GuardResult>();
      const router = await start([{ path: '', component: HomePage }, { path: 'later', component: UserPage, canActivate: [() => later.promise] }]);
      await expect(follow('/later').finished).rejects.toThrow('Prevented');
      later.resolve(false);
      await flush();
      expect(router.path()).toBe('/');
      expect(entries()).toEqual(['/']);
    });

    it('issues again a navigation an asynchronous guard lets go, keeping its history behavior and its data', async () => {
      const routes: Route[] = [{ path: '', component: HomePage }, { path: 'users/:id', component: UserPage, canActivate: [async () => true] }];
      const router = await start(routes);
      expect(await router.navigate('/users/1', { data: { a: 1 } })).toBe('done');
      expect(router.data()).toEqual({ a: 1 });
      expect(entries()).toEqual(['/', '/users/1']);
      expect(await router.navigate('/', { replace: true })).toBe('done');
      expect(await router.navigate('/users/2', { replace: true })).toBe('done');
      expect(entries()).toEqual(['/', '/users/2']);
      follow('/');
      await flush();
      follow('/users/3');
      await flush();
      expect(router.path()).toBe('/users/3');
      expect(entries()).toEqual(['/', '/users/2', '/', '/users/3']);
      navigation.dispatch(`${ORIGIN}/`, { navigationType: 'replace' });
      await flush();
      navigation.dispatch(`${ORIGIN}/users/4`, { navigationType: 'replace' });
      await flush();
      expect(entries()).toEqual(['/', '/users/2', '/', '/users/4']);
    });

    it('goes on with a navigation its guards hold when a script makes an entry for the page shown', async () => {
      const { promise, resolve } = Promise.withResolvers<boolean>();
      const router = await start([{ path: '', component: HomePage }, { path: 'held', component: HomePage, canActivate: [() => promise] }]);
      const outcome = router.navigate('/held');
      await navigation.dispatch(`${ORIGIN}/`, { navigationType: 'replace', sameDocument: true }).finished;
      expect(router.navigating()).toMatchObject({ path: '/held' });
      resolve(true);
      expect(await outcome).toBe('done');
      expect(entries()).toEqual(['/', '/held']);
    });

    it('calls the guards of the routes entered only, the outermost first, and stops at the first refusal', async () => {
      const calls: string[] = [];
      const guard = (name: string, answer: GuardResult = true): CanActivate => () => (calls.push(name), answer);
      const routes: Route[] = [
        { path: 'admin', component: AdminPage, canActivate: [guard('admin')], children: [
          { path: 'users/:id', component: UserPage, canActivate: [guard('users')] },
          { path: 'logs', component: UserPage, canActivate: [guard('logs', false), guard('never')] }
        ] }
      ];
      const router = await start(routes, '/admin/users/1');
      expect(calls).toEqual(['admin', 'users']);
      calls.length = 0;
      await router.navigate('/admin/users/2');
      expect(calls).toEqual(['users']);
      calls.length = 0;
      expect(await router.navigate('/admin/logs')).toBe('blocked');
      expect(calls).toEqual(['logs']);
    });

    it('calls the guards of a route shown again with other parameters, and of the routes below it', async () => {
      const calls: string[] = [];
      const guard = (name: string): CanActivate => ({ params }) => (calls.push(name), params.id !== '3');
      const leave = vi.fn<CanDeactivate>(() => true);
      const router = await start([{ path: 'org', component: AdminPage, canActivate: [guard('org')], children: [
        { path: ':id', component: UserPage, canActivate: [guard('id')], canDeactivate: [leave], children: [
          { path: 'posts', component: UserPage, canActivate: [guard('posts')] }
        ] }
      ] }], '/org/1/posts');
      const views = router[VIEWS]();
      calls.length = 0;
      expect(await router.navigate('/org/2/posts')).toBe('done');
      expect(calls).toEqual(['id', 'posts']);
      expect(router[VIEWS]()).toEqual(views);
      expect(await router.navigate('/org/3/posts')).toBe('blocked');
      expect(router.path()).toBe('/org/2/posts');
      expect(leave).not.toHaveBeenCalled();
    });

    it('gives the guards and the preloads of a route its own parameters, never the ones of a route below naming one alike', async () => {
      const calls: string[] = [];
      const mine: CanActivate = ({ params, from }) => (calls.push(`guard ${params.id} from ${from.params.id}`), params.id !== '3');
      const router = await start([{ path: '', component: HomePage }, { path: 'accounts/:id', component: AdminPage, canActivate: [mine], preload: { account: ({ params }) => params.id }, children: [
        { path: 'invoices/:id', component: UserPage, preload: { invoice: ({ params }) => params.id } }
      ] }], '/', undefined, withPreloads());
      expect(await router.navigate('/accounts/1/invoices/3')).toBe('done');
      expect(router.preloaded()).toEqual({ account: '1', invoice: '3' });
      expect(router.params()).toEqual({ id: '3' });

      // the page of another account, whatever the invoice
      expect(await router.navigate('/accounts/2/invoices/3')).toBe('done');
      expect(router.preloaded()).toEqual({ account: '2', invoice: '3' });
      expect(await router.navigate('/accounts/3/invoices/1')).toBe('blocked');

      // another invoice of the same account
      expect(await router.navigate('/accounts/2/invoices/4')).toBe('done');
      expect(calls).toEqual(['guard 1 from undefined', 'guard 2 from 3', 'guard 3 from 3']);
    });

    it('calls the guards, and the preloads, of a route shown again whose ** matches another rest', async () => {
      const guard = vi.fn<CanActivate>(({ params }) => params['**'] !== 'secret');
      const router = await start([{ path: 'docs/**', component: UserPage, canActivate: [guard], preload: { page: ({ params }) => params['**'] } }], '/docs/a', undefined, withPreloads());
      expect(await router.navigate('/docs/a/b')).toBe('done');
      expect(router.preloaded()).toEqual({ page: 'a/b' });
      expect(await router.navigate('/docs/secret')).toBe('blocked');
      expect(guard).toHaveBeenCalledTimes(3);
    });

    it('calls no guard for a change of the query or the fragment', async () => {
      const guard = vi.fn<CanActivate>(() => true);
      const router = await start([{ path: 'users/:id', component: UserPage, canActivate: [guard] }], '/users/1');
      guard.mockClear();
      await router.navigate('?tab=a');
      await router.navigate('#bio');
      expect(guard).not.toHaveBeenCalled();
      expect(router.url()).toBe('/users/1?tab=a#bio');
    });

    it('calls every guard again for a forced navigation', async () => {
      const activate = vi.fn<CanActivate>(async () => true);
      const deactivate = vi.fn<CanDeactivate>(() => true);
      const router = await start([{ path: 'users/:id', component: UserPage, canActivate: [activate], canDeactivate: [deactivate] }], '/users/1');
      expect(await router.navigate('/users/1', { force: true })).toBe('done');
      expect(router[RELOADS]()).toBe(1);
      expect(activate).toHaveBeenCalledTimes(2);
      expect(deactivate).toHaveBeenCalledTimes(1);
    });
  });

  describe('canDeactivate', () => {
    it('calls the guards of the routes left with their element, the innermost first', async () => {
      const calls: [string, Element | undefined][] = [];
      const guard = (name: string): CanDeactivate => element => (calls.push([name, element]), true);
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'admin', component: AdminPage, canDeactivate: [guard('admin')], children: [
          { path: 'users/:id', component: UserPage, canDeactivate: [guard('users')] }
        ] }
      ];
      const router = await start(routes, '/admin/users/1');
      const [admin, users] = router[VIEWS]() as RouteRecord[];
      const element = new UserPage();
      router[ELEMENTS].set(users, element);
      await router.navigate('/');
      expect(calls).toEqual([['users', element], ['admin', undefined]]);
      expect(admin.route).toBe(routes[1]);
    });

    it('refuses to leave a route a guard answers false to', async () => {
      const answer = deferred<GuardResult>();
      const router = await start([{ path: '', component: HomePage }, { path: 'edit', component: UserPage, canDeactivate: [() => answer.promise] }], '/edit');
      const outcome = router.navigate('/');
      answer.resolve(false);
      expect(await outcome).toBe('blocked');
      expect(router.path()).toBe('/edit');
    });

    it('gives a guard the parameters of the route it leaves, never the ones of a route below naming one alike', async () => {
      const calls: string[] = [];
      const leave = (name: string): CanDeactivate => (_, { from, params }) => (calls.push(`${name} ${from.params.id} to ${params.id}`), true);
      const router = await start([{ path: 'accounts/:id', component: AdminPage, canDeactivate: [leave('account')], children: [
        { path: 'invoices/:id', component: UserPage, canDeactivate: [leave('invoice')] }
      ] }, { path: 'users/:id', component: UserPage }], '/accounts/1/invoices/7');
      expect(await router.navigate('/users/9')).toBe('done');
      expect(calls).toEqual(['invoice 7 to 9', 'account 1 to 9']);
    });

    it('is called once when the guards of the target redirect', async () => {
      const deactivate = vi.fn<CanDeactivate>(() => true);
      const routes: Route[] = [
        { path: 'edit', component: UserPage, canDeactivate: [deactivate] },
        { path: 'admin', component: AdminPage, canActivate: [() => '/login'] },
        { path: 'login', component: HomePage }
      ];
      const router = await start(routes, '/edit');
      expect(await router.navigate('/admin')).toBe('redirected');
      expect(router.path()).toBe('/login');
      expect(deactivate).toHaveBeenCalledOnce();
    });
  });

  describe('canMatch', () => {
    it('makes the router try the routes after the one it refuses', async () => {
      const auth = { admin: false };
      const params: Record<string, string>[] = [];
      const routes: Route[] = [
        { path: 'org/:org', children: [
          { path: 'dashboard', component: AdminPage, canMatch: [({ params: given }) => (params.push({ ...given }), auth.admin)] },
          { path: 'dashboard', component: UserPage }
        ] },
        { path: '**', component: HomePage }
      ];
      const router = await start(routes, '/org/a/dashboard');
      expect(router[VIEWS]().map(record => record.component)).toEqual([UserPage]);
      auth.admin = true;
      await router.navigate('/org/b/dashboard');
      expect(router[VIEWS]().map(record => record.component)).toEqual([AdminPage]);
      expect(params).toEqual([{ org: 'a' }, { org: 'b' }]);
    });

    it('is called again when the parameters of the same route change, asynchronously too', async () => {
      const allowed = new Set(['1']);
      const guard = vi.fn<CanMatch>(async ({ params }) => allowed.has(params.id));
      const routes: Route[] = [{ path: 'users/:id', component: UserPage, canMatch: [guard] }, { path: '**', component: HomePage }];
      const router = await start(routes, '/users/1');
      expect(await router.navigate('/users/2')).toBe('done');
      expect(router.matches()).toEqual([routes[1]]);
      expect(guard).toHaveBeenCalledTimes(2);
    });

    it('leaves to the next routes a parameter whose value it refuses, whatever the route giving it', async () => {
      const numericId: CanMatch<':id'> = ({ params }) => /^\d+$/.test(params.id);
      const routes: Route[] = [{ path: 'orders/:id', component: UserPage, canMatch: [numericId] }, { path: '**', component: HomePage }];
      const router = await start(routes, '/orders/42');
      expect(router.matches()).toEqual([routes[0]]);
      await router.navigate('/orders/abc');
      expect(router.matches()).toEqual([routes[1]]);
    });

    it('ends the match on a redirect', async () => {
      const routes: Route[] = [
        { path: 'old', component: UserPage, canMatch: [() => ({ path: '/new', options: { query: { from: 'old' }, data: 1 } })] },
        { path: 'new', component: HomePage }
      ];
      const router = await start(routes, '/new');
      expect(await router.navigate('/old')).toBe('redirected');
      expect(router.url()).toBe('/new?from=old');
      expect(router.data()).toBe(1);
    });
  });

  describe('redirects', () => {
    it('leaves the application for the URL a guard gives, by a link, a move in the history and the first URL', async () => {
      let open = false;
      // as a browser, which tells the Navigation API about the document it is asked for
      const assign = vi.spyOn(location, 'assign').mockImplementation(url => void navigation.navigate(String(url)));
      const replace = vi.spyOn(location, 'replace').mockImplementation(() => {});
      // Chrome 125, the oldest supported, has no URL.parse
      vi.spyOn(URL, 'parse').mockImplementation(() => { throw new TypeError('URL.parse is not a function'); });
      const sso: CanActivate = ({ request }) => open || request !== undefined || { url: 'https://id.example.com/login' };
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'account', component: UserPage, canActivate: [sso] },
        // a path the server answers, of this origin and under the base: left all the same
        { path: 'export', component: UserPage, canActivate: [() => ({ url: `${ORIGIN}/api/export` })] },
        { path: '**', component: HomePage }
      ];
      const router = await start(routes);
      expect(await router.navigate('/account')).toBe('redirected');
      expect(assign).toHaveBeenCalledExactlyOnceWith('https://id.example.com/login');
      expect(await router.navigate('/export', { replace: true })).toBe('redirected');
      expect(replace).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/api/export`);
      expect(router.path()).toBe('/');
      // the entry of the document asked for, which the router left alone
      expect(navigation.history.map(entry => entry.url)).toEqual([`${ORIGIN}/`, 'https://id.example.com/login']);
      expect(router.navigating()).toBeNull();

      disposeProviders(document);
      resetRoot();
      open = true;
      const again = await start(routes, '/account');
      await again.navigate('/');
      open = false;
      navigation.traverse(0);
      await flush();
      expect(replace).toHaveBeenLastCalledWith('https://id.example.com/login');
      expect(replace).toHaveBeenCalledTimes(2);
      expect(again.path()).toBe('/');

      disposeProviders(document);
      resetRoot();
      const first = await start(routes, '/account');
      expect(replace).toHaveBeenCalledTimes(3);
      expect(first.matches()).toEqual([]);
      expect(navigation.history).toHaveLength(1);
    });

    it('follows a redirectTo, its parameters put in, keeping the query, the fragment and the data', async () => {
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'people/:id', redirectTo: '/users/:id' },
        { path: 'person/:id', redirectTo: 'users/:id/?tab=x#top' },
        { path: 'missing', redirectTo: '/users/:id' },
        { path: 'users/:id', component: UserPage },
        { path: 'users', component: UserPage }
      ];
      const router = await start(routes);
      expect(await router.navigate('/people/a%20b?tab=posts#bio', { data: 'kept' })).toBe('redirected');
      expect(router.url()).toBe('/users/a%20b?tab=posts#bio');
      expect(router.params()).toEqual({ id: 'a b' });
      expect(router.data()).toBe('kept');
      expect(entries()).toEqual(['/', '/users/a%20b?tab=posts#bio']);
      await router.navigate('/person/1?tab=y');
      expect(router.url()).toBe('/users/1/?tab=x#top');
      await router.navigate('/missing');
      expect(router.path()).toBe('/users/');
    });

    it('matches a redirect route only for the whole path', async () => {
      const router = await start([{ path: 'a', redirectTo: '/b' }, { path: 'a/c', component: UserPage }, { path: 'b', component: HomePage }]);
      await router.navigate('/a/c');
      expect(router.path()).toBe('/a/c');
    });

    it('redirects where a guard answers, to a target, or a query of the URL guarded', async () => {
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'admin', component: AdminPage, canActivate: [({ inject: given }) => given(AUTH).logged || '/login'] },
        { path: 'login', component: UserPage },
        { path: 'search', component: UserPage, canActivate: [({ query }) => query.q !== undefined || '?q=all'] }
      ];
      const router = await start(routes);
      expect(await router.navigate('/admin', { data: 'lost' })).toBe('redirected');
      expect(router.path()).toBe('/login');
      expect(router.data()).toBeUndefined();
      expect(await router.navigate('/search?page=2')).toBe('redirected');
      expect(router.url()).toBe('/search?q=all');
      expect(entries()).toEqual(['/', '/login', '/search?q=all']);
    });

    it('replaces the history entry when the redirect asks for it, or the navigation did', async () => {
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'a', component: UserPage, canActivate: [() => ({ path: '/b', options: { replace: true } })] },
        { path: 'c', component: UserPage, canActivate: [() => '/b'] },
        { path: 'b', component: AdminPage }
      ];
      const router = await start(routes);
      await router.navigate('/a');
      expect(entries()).toEqual(['/b']);
      await router.navigate('/');
      await router.navigate('/c', { replace: true });
      expect(entries()).toEqual(['/b', '/b']);
    });

    it('shows the current path redirected to without calling its guards again', async () => {
      const activate = vi.fn<CanActivate>(() => true);
      const routes: Route[] = [
        { path: 'users/:id', component: UserPage, canActivate: [activate] },
        { path: 'admin', component: AdminPage, canActivate: [() => '/users/1?denied=1'] }
      ];
      const router = await start(routes, '/users/1');
      expect(await router.navigate('/admin')).toBe('redirected');
      expect(router.url()).toBe('/users/1?denied=1');
      expect(activate).toHaveBeenCalledOnce();
    });

    it('rejects after too many redirects, naming them', async () => {
      const router = await start([{ path: '', component: HomePage }, { path: 'a', redirectTo: '/b' }, { path: 'b', component: UserPage, canActivate: [() => '/a'] }]);
      await expect(router.navigate('/a')).rejects.toThrow('The routes redirect in a loop: /a -> /b -> /a');
      expect(router.path()).toBe('/');
    });
  });

  describe('errors', () => {
    it('rejects the navigation with what a guard throws, at once or later', async () => {
      const error = new Error('down');
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'now', component: UserPage, canActivate: [() => { throw error; }] },
        { path: 'later', component: UserPage, canActivate: [() => Promise.reject(error)] }
      ];
      const router = await start(routes);
      await expect(router.navigate('/now')).rejects.toBe(error);
      await expect(router.navigate('/later')).rejects.toBe(error);
      expect(router.path()).toBe('/');
    });

    it('reports what a guard of a link throws', async () => {
      const error = new Error('down');
      const reportError = vi.fn();
      vi.stubGlobal('reportError', reportError);
      const router = await start([{ path: '', component: HomePage }, { path: 'now', component: UserPage, canActivate: [() => { throw error; }] }]);
      follow('/now');
      await flush();
      expect(reportError).toHaveBeenCalledWith(error);
      expect(router.path()).toBe('/');
    });

    it('rejects with the error of the loading of a route guarded, and reports it once for a link', async () => {
      const error = new Error('offline');
      const reported = vi.fn();
      vi.stubGlobal('reportError', reported);
      const load = (): Promise<never> => Promise.reject(error);
      const router = await start([
        { path: '', component: HomePage },
        { path: 'later', load, canActivate: [async () => true] },
        { path: 'now', load, canActivate: [() => true] }
      ]);
      for (const [index, path] of ['/later', '/now'].entries()) {
        await expect(router.navigate(path)).rejects.toBe(error);
        await flush();
        expect(reported).toHaveBeenCalledTimes(index);
        follow(path);
        await flush();
        expect(reported.mock.calls).toEqual(Array(index + 1).fill([error]));
        expect(router.path()).toBe('/');
      }
    });

    it('reports the error of the loading of the route a move in the history is redirected to, never its supersession', async () => {
      const error = new Error('offline');
      const reported = vi.fn();
      vi.stubGlobal('reportError', reported);
      let signed = true;
      const loading = deferred<CustomElementConstructor>();
      const load = vi.fn(() => loading.promise);
      const router = await start([
        { path: '', component: HomePage, canActivate: [() => signed || '/login'] },
        { path: 'login', load },
        { path: 'users', component: UserPage }
      ]);
      await router.navigate('/users');
      signed = false;
      void navigation.traverse(0).finished?.catch(() => undefined);
      await flush();
      await router.navigate('/users?a=1');
      loading.reject(error);
      await flush();
      expect(reported).not.toHaveBeenCalled();
      signed = true;
      await router.navigate('/');
      await router.navigate('/users');
      signed = false;
      load.mockRejectedValue(error);
      void navigation.traverse(2).finished?.catch(() => undefined);
      await flush();
      expect(reported.mock.calls).toEqual([[error]]);
      expect(router.path()).toBe('/users');
    });
  });

  describe('supersession', () => {
    it('cancels a navigation whose guards another one supersedes, calling no guard after', async () => {
      const first = deferred<GuardResult>();
      const second = vi.fn<CanActivate>(() => true);
      let signal!: AbortSignal;
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'slow', component: UserPage, canActivate: [context => (signal = context.signal, first.promise), second] },
        { path: 'fast', component: AdminPage }
      ];
      const router = await start(routes);
      const slow = router.navigate('/slow');
      const fast = router.navigate('/fast');
      expect(await slow).toBe('cancelled');
      expect(signal.aborted).toBe(true);
      first.resolve(true);
      expect(await fast).toBe('done');
      await flush();
      expect(second).not.toHaveBeenCalled();
      expect(router.path()).toBe('/fast');
    });

    it('ignores the answer and the error of a guarding superseded', async () => {
      const answer = deferred<GuardResult>();
      const error = deferred<GuardResult>();
      const reportError = vi.fn();
      vi.stubGlobal('reportError', reportError);
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'a', component: UserPage, canActivate: [() => answer.promise] },
        { path: 'b', component: UserPage, canActivate: [() => error.promise] },
        { path: 'c', component: AdminPage }
      ];
      const router = await start(routes);
      follow('/a');
      follow('/b');
      follow('/c');
      answer.resolve(true);
      error.reject(new Error('late'));
      await flush();
      expect(router.path()).toBe('/c');
      expect(reportError).not.toHaveBeenCalled();
    });

    it('cancels the navigation issued again when another one supersedes it', async () => {
      const load = deferred<CustomElementConstructor>();
      const routes: Route[] = [{ path: '', component: HomePage }, { path: 'slow', load: () => load.promise, canActivate: [async () => true] }, { path: 'fast', component: AdminPage }];
      const router = await start(routes);
      const slow = router.navigate('/slow');
      await flush();
      const fast = router.navigate('/fast');
      load.resolve(UserPage);
      expect(await slow).toBe('cancelled');
      expect(await fast).toBe('done');
    });

    it('abandons the guarding running once disposed', async () => {
      const answer = deferred<GuardResult>();
      const router = await start([{ path: '', component: HomePage }, { path: 'a', component: UserPage, canActivate: [() => answer.promise] }]);
      const outcome = router.navigate('/a');
      router[Symbol.dispose]();
      answer.resolve(true);
      expect(await outcome).toBe('cancelled');
      expect(router.path()).toBe('/');
    });

    it('guards a navigation issued again to another URL than the one it passed', async () => {
      const guard = vi.fn<CanActivate>(async () => true);
      const routes: Route[] = [{ path: '', component: HomePage }, { path: 'a', component: UserPage, canActivate: [guard] }, { path: 'b', component: AdminPage, canActivate: [guard] }];
      const router = await start(routes);
      const navigate = vi.spyOn(navigation, 'navigate');
      await router.navigate('/a');
      const passed = navigate.mock.calls[1][1]!.info;
      guard.mockClear();
      navigation.dispatch(`${ORIGIN}/b`, { navigationType: 'push', info: passed });
      await flush();
      expect(guard).toHaveBeenCalledOnce();
      expect(router.path()).toBe('/b');
    });
  });

  describe('moves in the history', () => {
    it('leaves its entry, the one of another page, to a move ended by a link the browser loads, maybe a file', async () => {
      const answer = deferred<GuardResult>();
      let answered: GuardResult | Promise<GuardResult> = true;
      const router = await start([{ path: '', component: HomePage, canActivate: [() => answered] }, { path: 'login', component: UserPage }]);
      await router.navigate('/login');
      answered = answer.promise;
      navigation.traverse(0).finished?.catch(() => undefined);
      await flush();
      const kept = [...navigation.history];
      const replaced = vi.spyOn(history, 'replaceState');
      navigation.dispatch(`${ORIGIN}/report.pdf`, { navigationType: 'push', canIntercept: false });
      // a file adds no entry
      navigation.history.splice(0, Infinity, ...kept);
      navigation.index = 0;
      answer.resolve(true);
      await flush();
      await flush();
      expect(router.path()).toBe('/login');
      expect(replaced).not.toHaveBeenCalled();
      expect(navigation.history.map(({ url }) => url)).toEqual([`${ORIGIN}/`, `${ORIGIN}/login`]);
    });

    /**
     * Starts a router whose second entry is guarded.
     *
     * @param guard - The `canDeactivate` guard of `/edit`.
     * @returns The router, showing `/edit` after `/`.
     */
    async function startEditing(guard: CanDeactivate): Promise<Router> {
      const router = await start([{ path: '', component: HomePage }, { path: 'edit', component: UserPage, canDeactivate: [guard] }, { path: 'other', component: AdminPage }]);
      await router.navigate('/edit');
      return router;
    }

    it('guards a move while the address bar shows it, never preventing it nor asking for it again', async () => {
      const answer = deferred<GuardResult>();
      const router = await startEditing(() => answer.promise);
      const traversals = vi.spyOn(navigation, 'traverseTo');
      const events: Event[] = [];
      navigation.addEventListener('navigate', event => events.push(event));
      navigation.traverse(0, true);
      await flush();
      expect(navigation.index).toBe(0);
      expect(router.path()).toBe('/edit');
      expect(router.navigating()).toMatchObject({ path: '/', navigationType: 'traverse' });
      answer.resolve(true);
      await flush();
      expect(router.path()).toBe('/');
      expect(router.navigating()).toBeNull();
      expect(events.map(event => event.defaultPrevented)).toEqual([false]);
      expect(traversals).not.toHaveBeenCalled();
    });

    it.each<[string, GuardResult]>([['takes back', false], ['redirects', '/other']])('%s a move its guards answer at once in the next task, once the browser made it', async (_what, answer) => {
      const router = await startEditing(() => answer);
      const issued = [vi.spyOn(navigation, 'traverseTo'), vi.spyOn(navigation, 'navigate')];
      navigation.traverse(0, true);
      for (let i = 0; i < 20; i++) {
        await Promise.resolve();
      }

      expect(issued.flatMap(spy => spy.mock.calls)).toHaveLength(0);
      await flush();
      expect(issued.flatMap(spy => spy.mock.calls)).toHaveLength(1);
      expect(router.path()).toBe(answer || '/edit');
    });

    it('takes back a refused move before ending it, for the browser to leave the focus where it is', async () => {
      await startEditing(async () => false);
      let ended: unknown;
      navigation.traverse(0).finished!.catch((error: unknown) => ended = error);
      await flush();
      expect(ended).toMatchObject({ name: 'AbortError', message: 'Superseded' });
    });

    it.each<[string, (router: Router) => unknown]>([
      ['a link its guards refuse too', () => follow('/other')],
      ['a link to the page shown', () => follow('/edit')],
      ['cancel()', router => router.cancel()]
    ])('takes back a move whose guarding is ended by %s', async (_what, interrupt) => {
      const answers = [deferred<GuardResult>(), deferred<GuardResult>()];
      let asked = 0;
      const router = await startEditing(() => answers[asked++].promise);
      navigation.traverse(0, true);
      await flush();
      expect(navigation.index).toBe(0);
      interrupt(router);
      answers[1].resolve(false);
      await flush();
      await flush();
      expect(navigation.index).toBe(1);
      expect(entries()).toEqual(['/', '/edit']);
      expect(router.path()).toBe('/edit');
      expect(router.navigating()).toBeNull();
      // what the guard of the move answers in the end changes nothing
      answers[0].resolve(true);
      await flush();
      expect(navigation.index).toBe(1);
      expect(router.path()).toBe('/edit');
    });

    it('shows a move once its guards let it', async () => {
      const router = await startEditing(async () => true);
      await navigation.traverse(0).finished;
      expect(router.path()).toBe('/');
    });

    it('takes back a move its guards refuse', async () => {
      const router = await startEditing(async () => false);
      const intercepted: unknown[] = [];
      navigation.addEventListener('navigate', event => intercepted.push((event as NavigateEvent).info));
      navigation.traverse(0);
      await flush();
      expect(navigation.index).toBe(1);
      expect(router.path()).toBe('/edit');
      expect(navigation.intercepted).toEqual({ focusReset: 'manual', scroll: 'manual' });
      expect(entries()).toEqual(['/', '/edit']);
    });

    it('takes back a refused move by replacing the entry when the entry shown is gone', async () => {
      const router = await startEditing(() => false);
      navigation.history[1].key = 'gone';
      navigation.traverse(0);
      await flush();
      expect(router.path()).toBe('/edit');
      expect(entries()).toEqual(['/edit', '/edit']);
      // the entry replaced is the one of the page from now on
      const issued = [vi.spyOn(navigation, 'traverseTo'), vi.spyOn(navigation, 'navigate')];
      follow('/other');
      await flush();
      expect(issued.flatMap(spy => spy.mock.calls)).toHaveLength(0);
    });

    it('shows the page of an entry it was going back to, once another page is shown', async () => {
      const router = await startEditing(async () => true);
      // as Chromium, which makes the move after the navigation asked for meanwhile
      await navigation.traverseTo(navigation.history[0].key, { info: REVERT }).finished;
      expect(router.path()).toBe('/');
      expect(entries()).toEqual(['/', '/edit']);
    });

    it('replaces the entry moved to with the URL a guard redirects to', async () => {
      const router = await startEditing(() => '/other');
      navigation.traverse(0);
      await flush();
      expect(router.path()).toBe('/other');
      expect(entries()).toEqual(['/other', '/edit']);
    });

    it('reports what a guard of a move throws, then takes it back', async () => {
      const error = new Error('down');
      const reportError = vi.fn();
      vi.stubGlobal('reportError', reportError);
      const router = await startEditing(async () => { throw error; });
      navigation.traverse(0);
      await flush();
      expect(reportError).toHaveBeenCalledWith(error);
      expect(router.path()).toBe('/edit');
    });

    it('ignores what a guard throws once a link superseded its move', async () => {
      const answer = deferred<GuardResult>();
      const reportError = vi.fn();
      vi.stubGlobal('reportError', reportError);
      const router = await startEditing(() => answer.promise);
      navigation.traverse(0);
      await flush();
      follow('/edit');
      answer.reject(new Error('late'));
      await flush();
      expect(router.path()).toBe('/edit');
      expect(reportError).not.toHaveBeenCalled();
    });

    it('follows no redirect of a move the browser aborts for a link to another application', async () => {
      const answer = deferred<GuardResult>();
      let held = false;
      const router = await start([
        { path: '', component: HomePage, canActivate: [() => held ? answer.promise : true] },
        { path: 'users', component: UserPage },
        { path: 'login', component: AdminPage }
      ]);
      await router.navigate('/users');
      held = true;
      void navigation.traverse(0).finished?.catch(() => undefined);
      await flush();
      navigation.dispatch('mailto:someone@example.com', { navigationType: 'replace', canIntercept: false });
      answer.resolve('/login');
      await flush();
      await flush();
      expect(router.path()).toBe('/users');
      expect(router.navigating()).toBeNull();
    });

    it('ignores the last answer of a move guarded another navigation supersedes', async () => {
      const answer = deferred<GuardResult>();
      const routes: Route[] = [{ path: '', component: HomePage, canActivate: [() => answer.promise] }, { path: 'other', component: AdminPage }];
      const router = await start(routes, '/other');
      navigation.history.unshift({ url: `${ORIGIN}/`, state: undefined, key: 'home' });
      navigation.index = 1;
      navigation.traverse(0);
      await flush();
      navigation.traverse(0);
      follow('/other?x=1');
      answer.resolve(true);
      await flush();
      expect(router.url()).toBe('/other?x=1');
    });

    it('takes back a refused move once more, with history.go, when traverseTo does not', async () => {
      let answer: GuardResult | Promise<GuardResult> = false;
      const router = await startEditing(async () => answer);
      const go = vi.spyOn(history, 'go').mockImplementation(delta => void setTimeout(() => navigation.traverse(navigation.index + delta!)));
      const reverts: unknown[] = [];
      navigation.addEventListener('navigate', event => {
        if ((event as NavigateEvent).info && ((event as NavigateEvent).info as { revert?: boolean }).revert) {
          reverts.push(event);
          event.preventDefault();
        }
      });
      navigation.traverse(0);
      await flush();
      await flush();
      await flush();
      expect(reverts).toHaveLength(1);
      expect(go).toHaveBeenCalledExactlyOnceWith(1);
      expect(navigation.index).toBe(1);
      expect(router.path()).toBe('/edit');
      expect(entries()).toEqual(['/', '/edit']);
      // the page stays as it is, its focus included
      expect(navigation.intercepted).toEqual({ focusReset: 'manual', scroll: 'manual' });
      expect(router.navigating()).toBeNull();

      // the next one too, over only once the URL is back: the browser would reset the focus
      const ends = vi.fn();
      navigation.addEventListener('navigatesuccess', ends);
      navigation.traverse(0);
      await flush();
      await flush();
      expect(reverts).toHaveLength(1);
      expect(go).toHaveBeenCalledTimes(2);
      expect(navigation.index).toBe(1);
      expect(navigation.intercepted).toEqual({ focusReset: 'manual', scroll: 'manual' });
      expect(ends).toHaveBeenCalledOnce();

      // the reader going forward again stops the guarding, as any navigation
      const leaving = deferred<GuardResult>();
      answer = leaving.promise;
      navigation.traverse(0);
      await flush();
      navigation.traverse(1);
      leaving.resolve('/other');
      await flush();
      await flush();
      expect(router.path()).toBe('/edit');
      expect(navigation.index).toBe(1);
    });

    it('ignores the answer of a move guarded another navigation supersedes', async () => {
      const answer = deferred<GuardResult>();
      const router = await startEditing(() => answer.promise);
      navigation.traverse(0);
      await flush();
      follow('/other');
      answer.resolve(true);
      await flush();
      expect(router.path()).toBe('/other');
    });
  });

  describe('the first navigation', () => {
    it('shows the current URL its guards let go', async () => {
      const guard = vi.fn<CanActivate>(async () => true);
      const router = await start([{ path: 'users/:id', component: UserPage, canActivate: [guard] }], '/users/1');
      expect(router.path()).toBe('/users/1');
      expect(guard.mock.calls[0][0]).toMatchObject({ navigationType: 'initial', from: { url: '/', path: '/', params: {} } });
    });

    it('runs no guard nor preload for a current URL out of the base, showing no route, then guards the next one', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/`;
      document.head.append(base);
      try {
        const guard = vi.fn<CanActivate>(async () => true);
        const preload = vi.fn(() => 'value');
        const router = await start([{ path: '', component: HomePage, canActivate: [guard], preload: { value: preload } }, { path: 'users/:id', component: UserPage, canActivate: [guard] }], '/elsewhere', undefined, withPreloads());
        expect(router.matches()).toEqual([]);
        expect(router.navigating()).toBeNull();
        expect(guard).not.toHaveBeenCalled();
        expect(preload).not.toHaveBeenCalled();
        expect(await router.navigate('/users/1')).toBe('done');
        expect(router.path()).toBe('/users/1');
        expect(navigation.history.at(-1)!.url).toBe(`${ORIGIN}/app/users/1`);
        expect(guard.mock.calls[0][0]).toMatchObject({ navigationType: 'push', path: '/users/1' });
      } finally {
        base.remove();
      }
    });

    it.each<[string, (signed: () => boolean) => Partial<Route>]>([
      ['canActivate', signed => ({ canActivate: [signed] })],
      ['an asynchronous canActivate', signed => ({ canActivate: [async () => signed()] })],
      ['canMatch', signed => ({ canMatch: [signed] })]
    ])('asks %s again for the first URL it refused, at each navigation to it', async (_what, guards) => {
      let signed = false;
      const guard = vi.fn(() => signed);
      const router = await start([{ path: 'admin', component: AdminPage, ...guards(guard) } as Route], '/admin');
      expect(router.matches()).toEqual([]);
      await router.navigate('/admin');
      await router.navigate('/admin?tab=1');
      expect(guard).toHaveBeenCalledTimes(3);
      expect(router.matches()).toEqual([]);
      signed = true;
      follow('/admin');
      await flush();
      expect(guard).toHaveBeenCalledTimes(4);
      expect(router.matches()).toHaveLength(1);
      expect(await router.navigate('/admin')).toBe('same-url');
      expect(guard).toHaveBeenCalledTimes(4);
    });

    it('guards and shows the root of the base after a first URL out of it, whose path is the root too', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/`;
      document.head.append(base);
      try {
        const guard = vi.fn<CanActivate>(async () => true);
        const preload = vi.fn(() => 'value');
        const router = await start([{ path: '', component: HomePage, canActivate: [guard], preload: { value: preload } }], '/elsewhere', undefined, withPreloads());
        expect(router.path()).toBe('/');
        expect(await router.navigate('/')).toBe('done');
        expect(navigation.history.at(-1)!.url).toBe(`${ORIGIN}/app/`);
        expect(router.matches().map(route => (route as { component?: unknown }).component)).toEqual([HomePage]);
        expect(guard).toHaveBeenCalledOnce();
        expect(router.preloaded()).toEqual({ value: 'value' });
      } finally {
        base.remove();
      }
    });

    it('shows no route for a current URL its guards refuse', async () => {
      const router = await start([{ path: 'users/:id', component: UserPage, canActivate: [() => false] }], '/users/1');
      expect(router.path()).toBe('/users/1');
      expect(router.matches()).toEqual([]);
    });

    it('replaces the entry with the URL its guards redirect to', async () => {
      const router = await start([{ path: '', redirectTo: '/home' }, { path: 'home', component: HomePage }], '/?a=1', 'kept');
      expect(router.url()).toBe('/home?a=1');
      expect(router.data()).toBe('kept');
      expect(entries()).toEqual(['/home?a=1']);
    });

    it('rejects the start of the root with what a guard throws, or the loading of the route redirected to', async () => {
      const error = new Error('down');
      await expect(start([{ path: '', component: HomePage, canActivate: [async () => { throw error; }] }])).rejects.toBe(error);
      disposeProviders(document);
      resetRoot();
      await expect(start([{ path: '', redirectTo: '/broken' }, { path: 'broken', load: () => Promise.reject(error) }])).rejects.toBe(error);
    });

    it('gives way to a navigation superseding it', async () => {
      const answer = deferred<GuardResult>();
      navigation = new FakeNavigation(`${ORIGIN}/slow`);
      (globalThis as { navigation?: unknown }).navigation = navigation;
      const routes: Route[] = [{ path: 'slow', component: UserPage, canActivate: [() => answer.promise] }, { path: 'fast', component: HomePage }];
      const started = provideRoot(provideRouter(routes, withGuards()));
      const router = inject(document, Router);
      await router.navigate('/fast');
      answer.resolve(true);
      await started;
      expect(router.path()).toBe('/fast');
    });

    it('starts on the page of a navigation superseding it, whatever its guards still wait for', async () => {
      navigation = new FakeNavigation(`${ORIGIN}/slow`);
      (globalThis as { navigation?: unknown }).navigation = navigation;
      const answer = deferred<GuardResult>();
      const started = provideRoot(provideRouter([
        { path: 'slow', component: UserPage, canActivate: [() => new Promise(() => {})] },
        { path: 'left', component: UserPage, canActivate: [() => new Promise(() => {})] },
        { path: 'fast', component: HomePage, canActivate: [() => answer.promise] }
      ], withGuards()));
      const router = inject(document, Router);
      let path: string | undefined;
      void Promise.resolve(started).then(() => path = router.path());
      follow('/left');
      await flush();
      follow('/fast');
      await flush();
      expect(path).toBeUndefined();
      answer.resolve(true);
      await started;
      expect(path).toBe('/fast');
    });

    it('is guarded again and shown when the navigation superseding it shows nothing', async () => {
      const reported = vi.fn();
      vi.stubGlobal('reportError', reported);
      const error = new Error('offline');
      for (const last of [
        { path: 'last', component: UserPage, canActivate: [async () => false] },
        { path: 'last', load: () => Promise.reject(error), canActivate: [() => true] }
      ]) {
        navigation = new FakeNavigation(`${ORIGIN}/slow`);
        (globalThis as { navigation?: unknown }).navigation = navigation;
        const guard = vi.fn<CanActivate>(async () => true).mockImplementationOnce(({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
        const started = provideRoot(provideRouter([{ path: 'slow', component: HomePage, canActivate: [guard] }, last], withGuards()));
        const router = inject(document, Router);
        follow('/last');
        await started;
        await flush();
        await flush();
        expect(guard).toHaveBeenCalledTimes(2);
        expect(guard.mock.lastCall![0].navigationType).toBe('initial');
        expect(router.matches()).toHaveLength(1);
        expect(router.path()).toBe('/slow');
        expect(router.navigating()).toBeNull();
        expect(navigation.currentEntry?.url).toBe(`${ORIGIN}/slow`);
        disposeProviders(document);
        resetRoot();
      }

      expect(reported.mock.calls).toEqual([[error]]);
    });

    it('replaces its entry when a link asks for it again, refused or let in, where WebKit would add one', async () => {
      const reported = vi.fn();
      vi.stubGlobal('reportError', reported);
      const error = new Error('boom');
      let answer: () => GuardResult = () => false;
      const router = await start([{ path: 'admin', component: AdminPage, canMatch: [() => answer()] }], '/admin');
      const link = (): void => void navigation.dispatch(`${ORIGIN}/admin`, { navigationType: 'push', sourceElement: document.createElement('a') });
      link();
      await flush();
      expect(router.matches()).toEqual([]);
      answer = () => {
        throw error;
      };
      link();
      await flush();
      // told as the error of any link
      expect(reported.mock.calls).toEqual([[error]]);
      answer = () => true;
      link();
      await flush();
      expect(router.matches()).toHaveLength(1);
      expect(navigation.history).toHaveLength(1);
    });

    it('starts showing nothing at once when it is disposed', async () => {
      navigation = new FakeNavigation(`${ORIGIN}/slow`);
      (globalThis as { navigation?: unknown }).navigation = navigation;
      const started = provideRoot(provideRouter([{ path: 'slow', component: HomePage, canActivate: [() => new Promise(() => {})] }], withGuards()));
      const router = inject(document, Router);
      disposeProviders(document);
      await expect(started).resolves.toBeUndefined();
      expect(router.matches()).toEqual([]);
    });

    it('is shown as its guards say, asked once, when a script loads another document, one of them maybe', async () => {
      const error = new Error('late');
      for (const [answer, shown] of [[async () => false, 0], [async () => true, 1], [() => Promise.reject(error), error]] as const) {
        navigation = new FakeNavigation(`${ORIGIN}/slow`);
        (globalThis as { navigation?: unknown }).navigation = navigation;
        const guard = vi.fn<CanActivate>(() => {
          navigation.dispatch('https://id.example.com/', { navigationType: 'push', canIntercept: false });
          return answer();
        });
        const started = Promise.resolve(provideRoot(provideRouter([{ path: 'slow', component: HomePage, canActivate: [guard] }], withGuards())));
        expect(await started.then(() => inject(document, Router).matches().length, (thrown: unknown) => thrown)).toBe(shown);
        await flush();
        expect(guard).toHaveBeenCalledOnce();
        disposeProviders(document);
        resetRoot();
      }
    });

    describe('when a link asks for another document, which may be a file leaving the application where it is', () => {
      /**
       * Starts on `/slow`, whose guard answers once a link the browser loads was followed.
       */
      const leave = (answer: GuardResult) => {
        navigation = new FakeNavigation(`${ORIGIN}/slow`);
        (globalThis as { navigation?: unknown }).navigation = navigation;
        const asked = deferred<GuardResult>();
        const guard = vi.fn<CanActivate>(() => asked.promise);
        const started = provideRoot(provideRouter([{ path: 'slow', component: HomePage, canActivate: [guard] }, { path: 'login', component: UserPage }], withGuards()));
        navigation.dispatch('https://example.com/file', { navigationType: 'push', canIntercept: false, sourceElement: document.createElement('a') });
        asked.resolve(answer);
        return { guard, router: inject(document, Router), started };
      };

      it('is shown as its guards say, asked once', async () => {
        const { guard, router, started } = leave(true);
        await started;
        expect(guard).toHaveBeenCalledOnce();
        expect(router.path()).toBe('/slow');
        expect(router.matches()).toHaveLength(1);
        expect(router.navigating()).toBeNull();
      });

      it('shows the page of a redirect without a navigation, which would stop the document loading', async () => {
        // as a browser, which tells the Navigation API about the entry replaced
        vi.spyOn(history, 'replaceState').mockImplementation((_state, _title, url) => void navigation.dispatch(String(url), { navigationType: 'replace' }));
        const navigate = vi.spyOn(FakeNavigation.prototype, 'navigate');
        for (const [data, answer] of [[undefined, '/login'], [{ from: 'slow' }, { path: '/login', options: { data: { from: 'slow' } } }]] as const) {
          const { router, started } = leave(answer);
          await started;
          await flush();
          expect(router.path()).toBe('/login');
          expect(router.data()).toEqual(data);
          expect(navigation.history.at(-1)).toMatchObject({ url: `${ORIGIN}/login`, state: data });
          expect(navigate).not.toHaveBeenCalled();
          // the navigations after it are the router's
          expect(await router.navigate('/slow?again')).toBe('redirected');
          navigate.mockClear();
          disposeProviders(document);
          resetRoot();
        }
      });

      it('lets it load for a while before a redirect out of the application', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
          const replace = vi.spyOn(location, 'replace').mockImplementation(() => {});
          const { router, started } = leave({ url: 'https://id.example.com/login' });
          await vi.advanceTimersByTimeAsync(900);
          expect(replace).not.toHaveBeenCalled();
          await vi.advanceTimersByTimeAsync(100);
          await started;
          expect(replace).toHaveBeenCalledExactlyOnceWith('https://id.example.com/login');
          expect(router.matches()).toEqual([]);
        } finally {
          vi.useRealTimers();
        }
      });

      it('never redirects out of the application once a link of the application was followed', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
          const replace = vi.spyOn(location, 'replace').mockImplementation(() => {});
          const { router, started } = leave({ url: 'https://id.example.com/login' });
          await vi.advanceTimersByTimeAsync(500);
          expect(await router.navigate('/login')).toBe('done');
          await vi.advanceTimersByTimeAsync(500);
          await started;
          expect(replace).not.toHaveBeenCalled();
          expect(router.path()).toBe('/login');
        } finally {
          vi.useRealTimers();
        }
      });
    });

    it('is shown when a link followed while its classes load shows nothing', async () => {
      const refusal = deferred<GuardResult>();
      const loading = deferred<CustomElementConstructor>();
      const refused: Route = { path: 'refused', component: UserPage, canActivate: [() => refusal.promise] };
      navigation = new FakeNavigation(`${ORIGIN}/lazy`);
      (globalThis as { navigation?: unknown }).navigation = navigation;
      const shown = vi.fn();
      void Promise.resolve(provideRoot(provideRouter([{ path: 'lazy', load: () => loading.promise, canActivate: [() => true] }, refused], withGuards()))).then(shown);
      await flush();
      follow('/refused');
      loading.resolve(HomePage);
      await flush();
      expect(shown).not.toHaveBeenCalled();
      refusal.resolve(false);
      await flush();
      expect(shown).toHaveBeenCalledOnce();
      expect(inject(document, Router).path()).toBe('/lazy');
    });

    it('goes on, as any navigation guarded, when a click leaves the document where it is', async () => {
      const answer = deferred<GuardResult>();
      navigation = new FakeNavigation(`${ORIGIN}/`);
      (globalThis as { navigation?: unknown }).navigation = navigation;
      const guard: CanActivate = () => answer.promise;
      const started = provideRoot(provideRouter([{ path: '', component: HomePage, canActivate: [guard] }, { path: 'slow', component: UserPage, canActivate: [guard] }], withGuards()));
      const router = inject(document, Router);
      const stays = (): void => {
        navigation.dispatch('mailto:someone@example.com', { navigationType: 'push', canIntercept: false });
        navigation.dispatch(`${ORIGIN}/file.pdf`, { navigationType: 'push', downloadRequest: '' });
      };
      stays();
      setTimeout(() => answer.resolve(true));
      await started;
      expect(router.matches()).toHaveLength(1);
      const slow = router.navigate('/slow');
      stays();
      await expect(slow).resolves.toBe('done');
      expect(router.path()).toBe('/slow');
    });

    it('ignores the error of a first navigation superseded, and shows the page of a redirect cancelled', async () => {
      const answer = deferred<GuardResult>();
      navigation = new FakeNavigation(`${ORIGIN}/slow`);
      (globalThis as { navigation?: unknown }).navigation = navigation;
      const routes: Route[] = [{ path: 'slow', component: UserPage, canActivate: [() => answer.promise] }, { path: 'fast', component: HomePage }];
      const started = provideRoot(provideRouter(routes, withGuards()));
      const router = inject(document, Router);
      await router.navigate('/fast');
      answer.reject(new Error('late'));
      await expect(started).resolves.toBeUndefined();
      disposeProviders(document);
      resetRoot();
      navigation = new FakeNavigation(`${ORIGIN}/`);
      (globalThis as { navigation?: unknown }).navigation = navigation;
      navigation.addEventListener('navigate', event => event.preventDefault());
      await provideRoot(provideRouter([{ path: '', redirectTo: '/home' }, { path: 'home', component: HomePage }], withGuards()));
      expect(inject(document, Router).path()).toBe('/home');
      expect(inject(document, Router).matches()).toHaveLength(1);
    });
  });

  it('gives the guards a path of the site for a page opened with // after the base', async () => {
    const seen = new Array<string>();
    const guard: CanActivate = ({ url, path }) => (seen.push(url, path), true);
    await start([{ path: 'login', component: HomePage }, { path: '**', component: UserPage, canActivate: [guard] }], '///evil.example/x?a=1#b');
    expect(seen).toEqual(['/evil.example/x?a=1#b', '/evil.example/x']);
  });

  describe('back/forward cache', () => {
    const cached = (type: 'pagehide' | 'pageshow', persisted = true) => dispatchEvent(Object.assign(new Event(type), { persisted }));
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'admin', component: AdminPage, canActivate: [() => true] },
      { path: 'team', canMatch: [() => true], children: [{ path: '', component: UserPage }] },
      { path: 'edit', component: UserPage, canDeactivate: [() => true] }
    ];

    // happy-dom has no popover
    const showPopover = vi.fn<(this: HTMLElement) => void>();

    beforeEach(() => {
      HTMLElement.prototype.showPopover = showPopover;
    });

    afterEach(() => {
      showPopover.mockReset();
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
      document.documentElement.removeAttribute('style');
      document.querySelectorAll('[popover]').forEach(cover => cover.remove());
    });

    it('hides a page a guard let in when the document is left, and loads it again when it is shown again', async () => {
      const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
      for (const path of ['/admin', '/team']) {
        const router = await start(routes);
        await router.navigate(path);
        vi.spyOn(location, 'href', 'get').mockReturnValue(ORIGIN + path);
        cached('pagehide', false);
        cached('pageshow', false);
        expect(document.documentElement.style.visibility).toBe('');
        expect(reload).not.toHaveBeenCalled();

        cached('pagehide');
        expect(document.documentElement.style.visibility).toBe('hidden');
        expect(document.documentElement.style.getPropertyPriority('visibility')).toBe('important');
        expect(document.documentElement.style.opacity).toBe('0');
        expect(document.documentElement.style.getPropertyPriority('opacity')).toBe('important');
        cached('pageshow');
        expect(reload).toHaveBeenCalledOnce();

        document.documentElement.removeAttribute('style');
        reload.mockClear();
        disposeProviders(document);
        resetRoot();
      }
    });

    it('covers the modal dialog of a page a guard let in, which no style of the root hides', async () => {
      const router = await start(routes, '/admin');
      cached('pagehide', false);
      expect(showPopover).not.toHaveBeenCalled();

      cached('pagehide');
      const [cover] = showPopover.mock.contexts as HTMLElement[];
      expect(showPopover).toHaveBeenCalledOnce();
      expect(cover.parentNode).toBe(document.documentElement);
      expect(cover.popover).toBe('manual');
      expect(cover.style.cssText).toContain('position: fixed; inset: 0');

      showPopover.mockClear();
      await router.navigate('/');
      cached('pagehide');
      expect(showPopover).not.toHaveBeenCalled();
    });

    it('loads again a document left while its first page was guarded, which shows nothing', async () => {
      const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
      vi.spyOn(location, 'href', 'get').mockReturnValue(`${ORIGIN}/admin`);
      // the spec ends with the page still guarded: the router disposed, `start` finds none to give
      void start([{ path: 'admin', component: AdminPage, canActivate: [() => new Promise<boolean>(() => {})] }], '/admin').catch(() => undefined);
      cached('pageshow', false);
      expect(reload).not.toHaveBeenCalled();
      cached('pageshow');
      expect(reload).toHaveBeenCalledOnce();
    });

    it('never lets the application refuse that reload: the page would stay hidden', async () => {
      vi.spyOn(location, 'reload').mockImplementation(() => {
        dispatchEvent(new Event('beforeunload', { cancelable: true }));
      });
      const asked = vi.fn();
      addEventListener('beforeunload', asked);
      try {
        await start(routes, '/admin');
        vi.spyOn(location, 'href', 'get').mockReturnValue(`${ORIGIN}/admin`);
        cached('pageshow');
        expect(location.reload).toHaveBeenCalledOnce();
        expect(asked).not.toHaveBeenCalled();
      } finally {
        removeEventListener('beforeunload', asked);
      }
    });

    it('leaves the reload to the browser when it tells of the move back first, as WebKit does', async () => {
      vi.spyOn(location, 'reload').mockImplementation(() => {});
      const guard = vi.fn<CanActivate>(() => true);
      const router = await start([{ path: 'admin', component: AdminPage, canActivate: [guard] }], '/admin');
      vi.spyOn(location, 'href', 'get').mockReturnValue(`${ORIGIN}/admin`);
      guard.mockClear();
      cached('pageshow');
      const { intercepted } = navigation;
      navigation.traverse(0);
      await flush();
      navigation.reload();
      await flush();

      expect(guard).not.toHaveBeenCalled();
      expect(navigation.intercepted).toBe(intercepted);
      expect(router.path()).toBe('/admin');
    });

    it('leaves the other pages as the browser shows them, and stops with the router', async () => {
      const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
      const router = await start(routes);
      for (const path of ['/', '/edit']) {
        await router.navigate(path);
        cached('pagehide');
        cached('pageshow');
        expect(document.documentElement.style.visibility).toBe('');
      }

      await router.navigate('/admin');
      disposeProviders(document);
      cached('pagehide');
      cached('pageshow');
      expect(document.documentElement.style.visibility).toBe('');
      expect(reload).not.toHaveBeenCalled();
    });
  });
});
