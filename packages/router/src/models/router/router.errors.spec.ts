// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineRouterOutlet, ROUTER_OUTLET_TAG, type RouterOutlet } from '../../elements/router-outlet/router-outlet.element';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import { notFound } from '../../utils/not-found/not-found.utils';
import { withErrorComponent } from '../../features/error-component/error-component.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import type { RouterFeature } from '../../types/router-feature.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { ELEMENTS, ErrorView, Router, VIEWS } from './router.model';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}
class LayoutPage extends HTMLElement {}
class ErrorPage extends HTMLElement {}
class AppErrorPage extends HTMLElement {}

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param routes - The routes.
 * @param path - The path, query and fragment shown.
 * @param options - The options of the router.
 * @returns The router.
 */
async function start(routes: readonly Route[], path = '/', ...features: readonly RouterFeature[]): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(routes, withPreloads(), ...features));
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

/**
 * The error page the router shows.
 *
 * @param router - The router.
 * @returns The error page, `undefined` for none.
 */
function errorView(router: Router): ErrorView | undefined {
  return router[VIEWS]().find(view => view instanceof ErrorView);
}

beforeAll(() => {
  loadSignals();
  customElements.define('errors-home-page', HomePage);
  customElements.define('errors-user-page', UserPage);
  customElements.define('errors-layout-page', LayoutPage);
  customElements.define('errors-error-page', ErrorPage);
  customElements.define('errors-app-error-page', AppErrorPage);
});

beforeEach(() => {
  // the router writes there the error of the error page it shows
  vi.spyOn(console, 'error').mockReturnValue();
});

afterEach(() => {
  document.body.replaceChildren();
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Router errors', () => {
  it('writes to the console the error of the error page shown, once, but the one of notFound()', async () => {
    const written = vi.spyOn(console, 'error').mockReturnValue();
    const error = new Error('down');
    const router = await start([
      { path: '', component: HomePage },
      { path: 'preload', component: UserPage, preload: { value: () => Promise.reject(error) } },
      { path: 'load', load: () => Promise.reject(error) },
      { path: 'gone', component: UserPage, preload: { value: () => Promise.reject(notFound()) } }
    ], '/', withErrorComponent(AppErrorPage));
    for (const [index, path] of ['/preload', '/load'].entries()) {
      await expect(router.navigate(path)).resolves.toBe('error');
      expect(written.mock.calls).toEqual(Array(index + 1).fill([error]));
    }

    await expect(router.navigate('/gone')).resolves.toBe('error');
    expect(written).toHaveBeenCalledTimes(2);
  });

  it('writes nothing to the console of the error of a navigation superseded', async () => {
    const written = vi.spyOn(console, 'error').mockReturnValue();
    const router = await start([
      { path: '', component: HomePage },
      { path: 'users', component: UserPage, errorComponent: ErrorPage, preload: {
        value: ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
      } }
    ]);
    const left = router.navigate('/users');
    await expect(router.navigate('/?a=1')).resolves.toBe('done');
    await expect(left).resolves.toBe('cancelled');
    await flush();
    expect(written).not.toHaveBeenCalled();
  });

  it('shows the error page of a route whose preload throws, at its URL', async () => {
    const error = new Error('down');
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'users/:id', component: UserPage, errorComponent: ErrorPage, preload: { user: () => { throw error; } } }
    ];
    const router = await start(routes);
    expect(router.error()).toBeUndefined();
    expect(await router.navigate('/users/1?tab=posts')).toBe('error');
    expect(router.url()).toBe('/users/1?tab=posts');
    expect(router.params()).toEqual({ id: '1' });
    expect(router.matches()).toEqual([routes[1]]);
    expect(router.error()).toBe(error);
    expect(router.preloaded()).toEqual({});
    expect(router[VIEWS]()).toEqual([expect.objectContaining({ component: ErrorPage, error })]);
    expect(errorView(router)?.record?.route).toBe(routes[1]);
  });

  it('handles the rejection of the preloads already called when a later one throws at once', async () => {
    const error = new Error('down');
    const unhandled = vi.fn();
    const node = (globalThis as unknown as { process: { on(event: string, listener: () => void): void; off(event: string, listener: () => void): void } }).process;
    node.on('unhandledRejection', unhandled);
    try {
      const routes: Route[] = [
        { path: '', component: HomePage },
        { path: 'users', component: UserPage, errorComponent: ErrorPage, preload: { slow: () => Promise.reject(new Error('later')), user: () => { throw error; } } }
      ];
      const router = await start(routes);
      expect(await router.navigate('/users')).toBe('error');
      expect(router.error()).toBe(error);
      await new Promise(resolve => setTimeout(resolve));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      node.off('unhandledRejection', unhandled);
    }
  });

  it('shows the error page once a preload or a guard rejects, telling the navigation', async () => {
    const error = new Error('down');
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'preload', component: UserPage, errorComponent: ErrorPage, preload: { user: () => Promise.reject(error) } },
      { path: 'guard', component: UserPage, errorComponent: ErrorPage, canActivate: [() => Promise.reject(error)] }
    ];
    const router = await start(routes);
    expect(await router.navigate('/preload')).toBe('error');
    expect(router.path()).toBe('/preload');
    expect(router.error()).toBe(error);
    expect(await router.navigate('/guard')).toBe('error');
    expect(router.path()).toBe('/guard');
    expect(navigation.history.map(entry => entry.url.slice(ORIGIN.length))).toEqual(['/', '/preload', '/guard']);
  });

  it('shows the error page of the closest route holding the one failing, in place of its element', async () => {
    const error = new Error('denied');
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'admin', component: LayoutPage, errorComponent: ErrorPage, children: [
        { path: 'users/:id', component: UserPage, canActivate: [() => { throw error; }] }
      ] },
      { path: 'shop', component: LayoutPage, children: [
        { path: 'group', errorComponent: ErrorPage, children: [
          { path: 'item', component: UserPage, preload: { item: () => { throw error; } } }
        ] }
      ] }
    ];
    const router = await start(routes);
    expect(await router.navigate('/admin/users/1')).toBe('error');
    expect(router.matches()).toEqual([routes[1]]);
    expect(router.params()).toEqual({ id: '1' });
    expect(router[VIEWS]()).toEqual([expect.objectContaining({ component: ErrorPage })]);
    // a route without element shows its error page in the outlet its nested routes use
    expect(await router.navigate('/shop/group/item')).toBe('error');
    expect(router.matches().map(route => route.path)).toEqual(['shop', 'group']);
    const views = router[VIEWS]();
    expect(views.length).toBe(2);
    expect((views[0] as { route?: Route }).route).toBe(routes[2]);
    expect(views[1]).toEqual(expect.objectContaining({ component: ErrorPage, error }));
  });

  it('shows the error page of the options for a route declaring none, nor its parents', async () => {
    const error = new Error('broken');
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'users', canMatch: [() => { throw error; }], component: UserPage }
    ];
    const router = await start(routes, '/', withErrorComponent(AppErrorPage));
    expect(await router.navigate('/users')).toBe('error');
    expect(router.matches()).toEqual([]);
    expect(router[VIEWS]()).toEqual([expect.objectContaining({ record: undefined, component: AppErrorPage, error })]);
  });

  it('tries the guards and the preloads again after an error page, whatever changed', async () => {
    let fail = true;
    const preload = vi.fn(() => {
      if (fail) {
        throw notFound();
      }

      return 'user';
    });
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'users/:id', component: UserPage, errorComponent: ErrorPage, preload: { user: preload } }
    ];
    const router = await start(routes);
    await router.navigate('/users/1');
    const first = errorView(router);
    expect(await router.navigate('/users/1', { force: true })).toBe('error');
    expect(errorView(router)).not.toBe(first);
    fail = false;
    expect(await router.navigate('?tab=posts')).toBe('done');
    expect(preload).toHaveBeenCalledTimes(3);
    expect(router.error()).toBeUndefined();
    expect(router.preloaded()).toEqual({ user: 'user' });
    expect(router[VIEWS]().map(view => (view as { route?: Route }).route)).toEqual([routes[1]]);
  });

  it('shows the error page of a route whose loading fails, in a table without guards', async () => {
    const error = new Error('chunk');
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'lazy', errorComponent: ErrorPage, load: () => Promise.reject(error) },
      { path: 'other', load: () => Promise.reject(error) }
    ];
    const router = await start(routes, '/', withErrorComponent(AppErrorPage));
    expect(await router.navigate('/lazy')).toBe('error');
    expect(router[VIEWS]()).toEqual([expect.objectContaining({ component: ErrorPage, error })]);
    expect(await router.navigate('/other')).toBe('error');
    expect(router[VIEWS]()).toEqual([expect.objectContaining({ component: AppErrorPage, error })]);
  });

  it('shows the error page of a loading failing after the guards, never loading the route showing it', async () => {
    const error = new Error('chunk');
    const load = vi.fn(() => Promise.resolve(LayoutPage));
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'admin', load, errorComponent: ErrorPage, children: [
        { path: 'logs', load: () => Promise.reject(error), preload: { logs: () => 'logs' } },
        { path: 'users', component: UserPage, preload: { users: () => { throw error; } } }
      ] }
    ];
    const router = await start(routes);
    expect(await router.navigate('/admin/logs')).toBe('error');
    expect(router.preloaded()).toEqual({});
    expect(router[VIEWS]()).toEqual([expect.objectContaining({ component: ErrorPage, error })]);
    load.mockClear();
    expect(await router.navigate('/admin/users')).toBe('error');
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps the values of the routes above the error page, whatever fails below them', async () => {
    const fail = (): never => {
      throw new Error('down');
    };
    const account = vi.fn(() => ({ name: 'Ada' }));
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'account', component: LayoutPage, preload: { account }, children: [
        { path: '', component: UserPage },
        { path: 'now', component: UserPage, errorComponent: ErrorPage, preload: { own: () => 1, orders: fail } },
        { path: 'later', component: UserPage, errorComponent: ErrorPage, preload: { orders: () => Promise.reject(new Error('down')) } },
        { path: 'lazy', load: () => Promise.reject(new Error('chunk')), errorComponent: ErrorPage, preload: { own: () => 1 } },
        { path: 'guarded', component: UserPage, errorComponent: ErrorPage, canActivate: [fail] },
        { path: 'unmatched', component: UserPage, errorComponent: ErrorPage, canMatch: [fail] }
      ] }
    ];
    const router = await start(routes, '/account');
    const shown = router.preloaded();
    expect(shown).toEqual({ account: { name: 'Ada' } });

    for (const path of ['now', 'later', 'lazy', 'guarded', 'unmatched']) {
      expect(await router.navigate('/account')).toMatch(/done|same-url/);
      account.mockClear();
      expect(await router.navigate(`/account/${path}`)).toBe('error');
      // the layout stays in the page, with the values it had
      expect(router.preloaded()).toEqual({ account: { name: 'Ada' } });
      expect(account).not.toHaveBeenCalled();
      // entered with the page failing below it, it gets them too
      await router.navigate('/');
      expect(await router.navigate(`/account/${path}`)).toBe('error');
      expect(router.preloaded()).toEqual({ account: { name: 'Ada' } });
      expect(account).toHaveBeenCalledOnce();
    }
  });

  it('waits for the values the routes above the error page still load, called once', async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const account = vi.fn(() => promise);
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'account', component: LayoutPage, preload: { account }, children: [
        { path: 'orders', component: UserPage, errorComponent: ErrorPage, preload: { orders: () => Promise.reject(notFound()) } }
      ] }
    ];
    const router = await start(routes);
    const outcome = router.navigate('/account/orders');
    await flush();
    expect(router.path()).toBe('/');

    resolve('Ada');
    expect(await outcome).toBe('error');
    expect(router.preloaded()).toEqual({ account: 'Ada' });
    expect(account).toHaveBeenCalledOnce();
  });

  it('shows the error page of a route above when its values fail too', async () => {
    const error = new Error('no account');
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'account', component: LayoutPage, errorComponent: AppErrorPage, preload: { account: () => flush().then(() => Promise.reject(error)) }, children: [
        { path: 'orders', component: UserPage, errorComponent: ErrorPage, preload: { orders: () => Promise.reject(notFound()) } }
      ] }
    ];
    const router = await start(routes);
    expect(await router.navigate('/account/orders')).toBe('error');
    expect(router[VIEWS]()).toEqual([expect.objectContaining({ component: AppErrorPage, error })]);
    expect(router.preloaded()).toEqual({});
  });

  it('calls the guards of the page left and of the routes above when a canMatch guard throws, before their preloads', async () => {
    const account = vi.fn(() => 'Ada');
    const canDeactivate = vi.fn(() => false);
    const canActivate = vi.fn(() => false);
    const routes: Route[] = [
      { path: '', component: HomePage, canDeactivate: [canDeactivate] },
      { path: 'account', component: LayoutPage, canActivate: [canActivate], preload: { account }, children: [
        { path: 'orders', component: UserPage, errorComponent: ErrorPage, canMatch: [() => Promise.reject(new Error('down'))] }
      ] }
    ];
    const router = await start(routes);
    expect(await router.navigate('/account/orders')).toBe('blocked');
    expect(canActivate).not.toHaveBeenCalled();

    canDeactivate.mockReturnValue(true);
    expect(await router.navigate('/account/orders')).toBe('blocked');
    expect(canActivate).toHaveBeenCalledOnce();
    expect(account).not.toHaveBeenCalled();
    expect(router.path()).toBe('/');

    canActivate.mockReturnValue(true);
    expect(await router.navigate('/account/orders')).toBe('error');
    expect(router.preloaded()).toEqual({ account: 'Ada' });
  });

  it('rejects the navigation with the error of a canDeactivate guard, an error page shown or not', async () => {
    const error = new Error('leave');
    const routes: Route[] = [
      { path: '', component: HomePage, canDeactivate: [() => { throw error; }] },
      { path: 'users', component: UserPage }
    ];
    const router = await start(routes, '/', withErrorComponent(AppErrorPage));
    await expect(router.navigate('/users')).rejects.toBe(error);
    expect(router.error()).toBeUndefined();
  });

  it('shows the error page of the options when the routes redirect in a loop', async () => {
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'a', redirectTo: 'b' },
      { path: 'b', component: UserPage, errorComponent: ErrorPage, canActivate: [() => '/a'] }
    ];
    const router = await start(routes, '/', withErrorComponent(AppErrorPage));
    expect(await router.navigate('/a')).toBe('error');
    expect(router[VIEWS]()).toEqual([expect.objectContaining({ record: undefined, component: AppErrorPage })]);
    expect((router.error() as Error).message).toMatch(/^The routes redirect in a loop: \/a -> \/b -> /);
  });

  it('shows the error page of the options, never another site, when a route or a guard redirects out of the application', async () => {
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'out', redirectTo: 'https://evil.example/x' },
      { path: 'host', component: UserPage, canActivate: [() => '/..//evil.example'] },
      { path: 'command', component: UserPage, canActivate: [() => ({ path: '\\\\evil.example' })] }
    ];
    const router = await start(routes, '/', withErrorComponent(AppErrorPage));
    for (const path of ['/out', '/host', '/command']) {
      expect(await router.navigate(path), path).toBe('error');
      expect(router[VIEWS]()).toEqual([expect.objectContaining({ record: undefined, component: AppErrorPage })]);
      expect(router.error()).toBeInstanceOf(TypeError);
      await router.navigate('/');
    }
  });

  it('starts the root on the error page of the first URL', async () => {
    const error = new Error('down');
    const router = await start([{ path: '', component: HomePage, errorComponent: ErrorPage, preload: { value: async () => { throw error; } } }]);
    expect(router.path()).toBe('/');
    expect(router.error()).toBe(error);
  });

  it('shows the error page of a move in the history', async () => {
    const error = new Error('down');
    let fail = false;
    const routes: Route[] = [
      { path: '', component: HomePage, errorComponent: ErrorPage, preload: { value: async () => { if (fail) { throw error; } return 'home'; } } },
      { path: 'users', component: UserPage }
    ];
    const router = await start(routes);
    await router.navigate('/users');
    fail = true;
    await navigation.traverse(0).finished;
    await flush();
    expect(router.path()).toBe('/');
    expect(navigation.index).toBe(0);
    expect(router.error()).toBe(error);
  });

  it('abandons the canMatch guards of a navigation another one supersedes, showing no error page', async () => {
    let release!: () => void;
    const second = vi.fn(() => true);
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'slow', component: UserPage, errorComponent: ErrorPage, canMatch: [() => new Promise<boolean>(resolve => release = () => resolve(true)), second] },
      { path: 'fast', component: UserPage }
    ];
    const router = await start(routes);
    const slow = router.navigate('/slow');
    expect(await router.navigate('/fast')).toBe('done');
    release();
    expect(await slow).toBe('cancelled');
    await flush();
    expect(second).not.toHaveBeenCalled();
    expect(router.error()).toBeUndefined();
  });

  it('creates the error page in the outlet, for each failure, without giving it to the canDeactivate guards', async () => {
    let fail = true;
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'users', component: UserPage, errorComponent: ErrorPage, preload: { value: () => { if (fail) { throw new Error('down'); } return 1; } } }
    ];
    const router = await start(routes);
    defineRouterOutlet();
    const outlet = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
    document.body.append(outlet);
    await router.navigate('/users');
    await flush();
    const page = outlet.firstElementChild;
    expect(page).toBeInstanceOf(ErrorPage);
    expect(router[ELEMENTS].size).toBe(0);
    await router.navigate('/users', { force: true });
    await flush();
    expect(outlet.firstElementChild).toBeInstanceOf(ErrorPage);
    expect(outlet.firstElementChild).not.toBe(page);
    fail = false;
    await router.navigate('/users', { force: true });
    await flush();
    expect(outlet.firstElementChild).toBeInstanceOf(UserPage);
    expect([...router[ELEMENTS].values()]).toEqual([outlet.firstElementChild]);
  });
});
