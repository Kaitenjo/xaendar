// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { withGuards } from '../../features/guards/guards.feature';
import { withServerPaths } from '../../features/server-paths/server-paths.feature';
import { Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import { provideRouter } from '../provide-router/provide-router.utils';
import { back, canGoBack } from './history.utils';

const ORIGIN = location.origin;

class Page extends HTMLElement {}

const failure = new Error('down');

/**
 * Waits for the promises and the tasks queued to run.
 *
 * @returns A promise fulfilled once they ran.
 */
function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API whose history holds the given paths, the last one shown.
 *
 * @param paths - The paths of the history entries.
 * @returns The router.
 */
async function start(...paths: string[]): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + paths[0]);
  for (const path of paths.slice(1)) {
    navigation.history.push({ url: ORIGIN + path, state: undefined, key: `key-${path}` });
    navigation.index++;
  }

  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter([
    { path: '', component: Page },
    { path: 'orders', component: Page },
    { path: 'orders/:id', component: Page },
    { path: 'moved', component: Page, canActivate: [() => '/orders'] },
    { path: 'locked', component: Page, canDeactivate: [(_element, { path }) => path === '/failing'] },
    { path: 'failing', component: Page, canActivate: [() => { throw failure; }] }
  ], withGuards(), withServerPaths('auth/**')));
  return inject(document, Router);
}

beforeAll(() => {
  loadSignals();
  customElements.define('history-page', Page);
});

afterEach(() => {
  document.head.replaceChildren();
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.unstubAllGlobals();
});

describe('canGoBack()', () => {
  it('tells whether the entry before the page shown is a page of the application, again after each navigation', async () => {
    const router = await start('/orders');
    const runs = vi.fn();
    const watched = new Signal.Computed(() => {
      runs();
      return canGoBack(router);
    });
    new Signal.subtle.Watcher(() => {}).watch(watched);

    expect(watched.get()).toBe(false);
    await router.navigate('/orders/7');
    expect(watched.get()).toBe(true);
    expect(runs).toHaveBeenCalledTimes(2);
  });

  it('tells it again for an entry with the URL already shown: one a script makes, and a redirect to the page shown', async () => {
    const router = await start('/orders');
    const watched = new Signal.Computed(() => canGoBack(router));
    expect(watched.get()).toBe(false);

    await navigation.dispatch(`${ORIGIN}/orders`, { navigationType: 'push', sameDocument: true }).finished;
    expect(watched.get()).toBe(true);
    await navigation.traverse(0).finished;
    expect(watched.get()).toBe(false);

    expect(await router.navigate('/moved')).toBe('redirected');
    expect(router.url()).toBe('/orders');
    expect(watched.get()).toBe(true);
  });

  it('counts no entry out of the base of the application, nor a server without history', async () => {
    const base = document.createElement('base');
    base.href = `${ORIGIN}/app/`;
    document.head.append(base);
    const router = await start('/other/page', '/app', '/app/orders', '/app/orders/7');

    expect(canGoBack(router)).toBe(true);
    back(router);
    await flush();
    expect(router.path()).toBe('/orders');
    expect(canGoBack(router)).toBe(true);
    back(router);
    await flush();
    expect(router.path()).toBe('/');
    expect(canGoBack(router)).toBe(false);

    delete (globalThis as { navigation?: unknown }).navigation;
    expect(canGoBack(router)).toBe(false);
  });
});

describe('a page before the one shown which the server answers', () => {
  it('is none of the application: back() navigates to the fallback', async () => {
    const router = await start('/auth/callback', '/orders');
    expect(canGoBack(router)).toBe(false);
    expect(back(router)).toBe(false);
    await flush();
    expect(router.path()).toBe('/');
    expect(navigation.history.map(({ url }) => url)).toEqual([`${ORIGIN}/auth/callback`, `${ORIGIN}/`]);
  });
});

describe('back()', () => {
  it('moves back in the history when the page before is one of the application', async () => {
    const router = await start('/orders', '/orders/7');

    expect(back(router, '/')).toBe(true);
    await flush();
    expect(router.path()).toBe('/orders');
    expect(navigation.index).toBe(0);
    expect(navigation.history).toHaveLength(2);
  });

  it('navigates to the fallback, replacing the entry, without a page to go back to', async () => {
    const router = await start('/orders/7');

    expect(back(router, '/orders')).toBe(false);
    await flush();
    expect(navigation.history.map(entry => entry.url)).toEqual([`${ORIGIN}/orders`]);

    expect(back(router)).toBe(false);
    await flush();
    expect(navigation.history.map(entry => entry.url)).toEqual([`${ORIGIN}/`]);
  });

  it('leaves the page where a guard keeps it, and reports what the fallback rejects with', async () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    const router = await start('/orders', '/locked');

    expect(back(router)).toBe(true);
    await flush();
    expect(router.path()).toBe('/locked');
    expect(reported).not.toHaveBeenCalled();

    navigation.history.shift();
    navigation.index = 0;
    expect(back(router, '/failing')).toBe(false);
    await flush();
    expect(reported).toHaveBeenCalledExactlyOnceWith(failure);
  });
});
