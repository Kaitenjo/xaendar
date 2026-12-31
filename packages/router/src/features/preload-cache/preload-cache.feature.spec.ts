// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRouter, type RouterHarness } from '../../testing';
import type { Route } from '../../types/route.type';
import { withPreloads } from '../preloads/preloads.feature';
import { withPreloadCache } from './preload-cache.feature';

class ListPage extends HTMLElement {}
class UserPage extends HTMLElement {}
class ShellPage extends HTMLElement {}
class ErrorPage extends HTMLElement {}

let app: RouterHarness | undefined;
let now = 0;

/**
 * Starts the router with the guards and the cache of the preloads.
 *
 * @param routes - The routes.
 * @param url - The URL shown first.
 * @returns The harness.
 */
async function start(routes: readonly Route[], url = '/'): Promise<RouterHarness> {
  app = await startRouter(routes, { url, features: [withPreloads(), withPreloadCache()] });
  return app;
}

/**
 * Moves to an entry of the history as the buttons of the browser do, then waits for the outlets.
 *
 * @param harness - The router of the spec.
 * @param index - The index of the entry.
 */
async function traverse(harness: RouterHarness, index: number): Promise<void> {
  await harness.navigation.traverse(index).finished!.catch(() => undefined);
  await harness.settled();
}

/**
 * A preload counting its calls, giving a new object of values each time.
 *
 * @returns The preload and its calls.
 */
function counted(): ReturnType<typeof vi.fn<(context: { params: Readonly<Record<string, string>> }) => { id: string; call: number }>> {
  let calls = 0;
  return vi.fn((context: { params: Readonly<Record<string, string>> }) => ({ id: context.params.id ?? '', call: ++calls }));
}

beforeAll(() => {
  loadSignals();
  customElements.define('cache-list-page', ListPage);
  customElements.define('cache-user-page', UserPage);
  customElements.define('cache-shell-page', ShellPage);
  customElements.define('cache-error-page', ErrorPage);
});

afterEach(() => {
  app?.[Symbol.dispose]();
  app = undefined;
  now = 0;
  vi.restoreAllMocks();
});

describe('withPreloadCache', () => {
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });

  it('gives back the values of the entry a move back or forward goes to, without preloading them again', async () => {
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true }
    ]);
    await harness.navigate('/users/1');
    const first = harness.router.preloaded().user;
    await harness.navigate('/');
    await harness.back();
    expect(user).toHaveBeenCalledTimes(1);
    expect(harness.router.preloaded().user).toBe(first);
    await harness.back();
    await traverse(harness, 1);
    expect(user).toHaveBeenCalledTimes(1);
    expect(harness.router.preloaded().user).toBe(first);
  });

  it('gives back the values to the entries a script made for the page, as `history.replaceState` does', async () => {
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true }
    ]);
    const { navigation } = harness;
    const makeEntry = async (navigationType: 'push' | 'replace'): Promise<unknown> => navigation.dispatch(navigation.currentEntry.url!, { navigationType, sameDocument: true }).finished;
    // nothing to keep for the first page
    await makeEntry('replace');
    await harness.navigate('/users/1');
    await makeEntry('replace');
    await makeEntry('push');
    await harness.navigate('/');
    await harness.back();
    await traverse(harness, 0);
    await traverse(harness, 1);
    expect(harness.router.path()).toBe('/users/1');
    expect(user).toHaveBeenCalledTimes(1);
  });

  it('preloads again past the time the route keeps its values, counted from when they were loaded', async () => {
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: 1000 }
    ]);
    await harness.navigate('/users/1');
    now = 600;
    await harness.navigate('/');
    await harness.back();
    expect(user).toHaveBeenCalledTimes(1);
    // shown again, the values keep the time they were loaded at
    now = 1000;
    await harness.navigate('/');
    await harness.back();
    expect(user).toHaveBeenCalledTimes(1);
    now = 1001;
    await harness.navigate('/');
    await harness.back();
    expect(user).toHaveBeenCalledTimes(2);
    expect(harness.router.preloaded().user).toEqual({ id: '1', call: 2 });
  });

  it('preloads again the routes without preloadKeep, and the ones below a route preloading again', async () => {
    const shell = counted();
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      {
        path: 'users',
        component: ShellPage,
        preload: { shell },
        children: [{ path: ':id', component: UserPage, preload: { user }, preloadKeep: true }]
      }
    ]);
    await harness.navigate('/users/1');
    await harness.navigate('/');
    await harness.back();
    expect(shell).toHaveBeenCalledTimes(2);
    expect(user).toHaveBeenCalledTimes(2);
  });

  it('keeps the values of the route above when only it declares preloadKeep', async () => {
    const shell = counted();
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      {
        path: 'users',
        component: ShellPage,
        preload: { shell },
        preloadKeep: true,
        children: [{ path: ':id', component: UserPage, preload: { user } }]
      }
    ]);
    await harness.navigate('/users/1');
    await harness.navigate('/');
    await harness.back();
    expect(shell).toHaveBeenCalledTimes(1);
    expect(user).toHaveBeenCalledTimes(2);
  });

  it('preloads again for a new entry, with force and for a move redirected, keeping the values of the last time', async () => {
    const user = counted();
    let redirect = false;
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'login', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true, canActivate: [() => !redirect || '/login'] }
    ]);
    await harness.navigate('/users/1');
    await harness.navigate('/');
    await harness.navigate('/users/1');
    expect(user).toHaveBeenCalledTimes(2);
    await harness.navigate('/users/1', { force: true, replace: true });
    expect(user).toHaveBeenCalledTimes(3);
    await harness.navigate('/');
    await harness.back();
    expect(user).toHaveBeenCalledTimes(3);
    expect(harness.router.preloaded().user).toEqual({ id: '1', call: 3 });
    await harness.navigate('/');
    redirect = true;
    await harness.back();
    expect(harness.router.path()).toBe('/login');
    redirect = false;
    await harness.navigate('/users/1');
    expect(user).toHaveBeenCalledTimes(4);
  });

  it('never keeps the values of the first page, which may come from the server', async () => {
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true }
    ], '/users/1');
    await harness.navigate('/');
    await harness.back();
    expect(user).toHaveBeenCalledTimes(2);
  });

  it('never keeps the values of the first page shown again by another entry, of the same path or below the same route', async () => {
    const user = counted();
    const posts = counted();
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: ShellPage, preload: { user }, preloadKeep: true, children: [{ path: '' }, { path: 'posts', component: UserPage, preload: { posts } }] }
    ], '/users/1');
    await harness.navigate('/users/1#bio');
    await harness.navigate('/users/1/posts');
    await harness.navigate('/');
    await harness.back();
    await harness.back();
    expect(user).toHaveBeenCalledTimes(2);
    // shown again by an entry after the first page, the new values are kept
    await traverse(harness, 3);
    await harness.back();
    expect(user).toHaveBeenCalledTimes(2);
  });

  it('gives back the values of the entry a move in the history guarded meanwhile goes to', async () => {
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true, canActivate: [async () => true] }
    ]);
    await harness.navigate('/users/1');
    const first = harness.router.preloaded().user;
    await harness.navigate('/');
    await traverse(harness, 1);
    expect(harness.router.path()).toBe('/users/1');
    expect(user).toHaveBeenCalledTimes(1);
    expect(harness.router.preloaded().user).toBe(first);
  });

  it('forgets an entry showing an error page, and the entries the history no longer holds', async () => {
    let fail = false;
    const user = vi.fn((context: { params: Readonly<Record<string, string>> }) => {
      if (fail) {
        throw new Error('down');
      }

      return context.params.id;
    });
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true, errorComponent: ErrorPage }
    ]);
    await harness.navigate('/users/1');
    await harness.navigate('/users/2');
    // the entry of /users/2 shows the error page of the page tried again
    fail = true;
    await harness.navigate('/users/2', { force: true, replace: true });
    expect(harness.page()).toBeInstanceOf(ErrorPage);
    fail = false;
    await harness.back();
    expect(user).toHaveBeenCalledTimes(3);
    await traverse(harness, 2);
    expect(user).toHaveBeenCalledTimes(4);
    // the push after going back drops the entry of /users/2
    await harness.back();
    await harness.back();
    await harness.navigate('/users/3');
    expect(harness.navigation.entries().map(({ url }) => new URL(url!).pathname)).toEqual(['/', '/users/3']);
    expect(user).toHaveBeenCalledTimes(5);
  });

  it('forgets every entry on refresh() and when disposed', async () => {
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true }
    ]);
    await harness.navigate('/users/1');
    await harness.navigate('/');
    await harness.router.refresh();
    await harness.back();
    expect(user).toHaveBeenCalledTimes(2);
    harness.router[Symbol.dispose]();
  });

  it('keeps the values refresh() loads while another page loads for the entry of the page shown', async () => {
    const user = counted();
    let load!: () => void;
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true },
      { path: 'lazy', load: () => new Promise(resolve => load = () => resolve(ListPage)) }
    ]);
    await harness.navigate('/users/1');
    const outcome = harness.router.navigate('/lazy');
    await harness.router.refresh();
    const refreshed = harness.router.preloaded().user;
    load();
    expect(await outcome).toBe('done');
    await harness.back();
    expect(harness.router.preloaded().user).toBe(refreshed);
    expect(user).toHaveBeenCalledTimes(2);
  });

  it('keeps nothing without a current entry', async () => {
    const user = counted();
    const harness = await start([
      { path: '', component: ListPage },
      { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: true }
    ]);
    const entry = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(harness.navigation), 'currentEntry')!;
    Object.defineProperty(harness.navigation, 'currentEntry', { configurable: true, get: () => null });
    await harness.navigate('/users/1');
    Object.defineProperty(harness.navigation, 'currentEntry', entry);
    await harness.navigate('/');
    await harness.back();
    expect(user).toHaveBeenCalledTimes(2);
  });
});
