// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import { withGuards } from '../../features/guards/guards.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import type { Transfer } from '../../utils/server-transfer/server-transfer.utils';
import { Router } from './router.model';

// The flags of the build read through getters, so that a spec checks what the bundle of a browser leaves out
const flags = vi.hoisted(() => ({ server: true, hydration: true }));
vi.mock('../../utils/build-flags/build-flags.utils', () => ({
  get SERVER() {
    return flags.server;
  },
  get HYDRATION() {
    return flags.hydration;
  }
}));

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}

const guard = vi.fn(() => true);
const preload = vi.fn(({ params }: { params: Readonly<Record<string, string>> }) => ({ name: `user ${params['id']}` }));

const ROUTES: readonly Route[] = [
  { path: '', component: HomePage },
  { path: 'users/:id', load: () => Promise.resolve(UserPage), canActivate: [guard], preload: { user: preload } }
];

/**
 * What the server transferred for `/users/7?tab=posts`.
 */
const TRANSFER: Transfer = { base: '/', path: '/users/7', search: '?tab=posts', records: [1], preloads: [{ user: { name: 'server user 7' } }] };

/**
 * Starts a router on an URL of a page holding the transfer state given.
 *
 * @param path - The path, query and fragment shown.
 * @param transfer - What the server transferred, nothing without.
 * @param data - The data of the history entry.
 * @param providers - The routes and their features.
 * @returns The router.
 */
async function start(path: string, transfer?: unknown, data?: unknown, providers = provideRouter(ROUTES, withPreloads())): Promise<Router> {
  const navigation = new FakeNavigation(ORIGIN + path, data);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  document.head.innerHTML = `<script type="application/json" data-xd-state>${JSON.stringify({ app: 1 })}</script>`
    + (transfer === undefined ? '' : `<script type="application/json" data-xd-state>${JSON.stringify({ 'xaendar.router': transfer })}</script>`);
  await provideRoot(providers);
  return inject(document, Router);
}

beforeAll(() => {
  loadSignals();
  customElements.define('transfer-home-page', HomePage);
  customElements.define('transfer-user-page', UserPage);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  document.head.replaceChildren();
  guard.mockClear();
  preload.mockClear();
  flags.hydration = true;
});

describe('Router reusing the navigation of the server', () => {
  it('shows the routes and the values the server preloaded at the first navigation, running no guard nor preload', async () => {
    const router = await start('/users/7?tab=posts#bio', TRANSFER);

    expect(router.path()).toBe('/users/7');
    expect(router.params()).toEqual({ id: '7' });
    expect(router.preloaded()).toEqual({ user: { name: 'server user 7' } });
    expect(router.matches()).toEqual([ROUTES[1]]);
    expect(guard).not.toHaveBeenCalled();
    expect(preload).not.toHaveBeenCalled();
    expect(router.navigating()).toBeNull();

    await router.navigate('/users/8');
    expect(preload).toHaveBeenCalledTimes(1);
    expect(router.preloaded()).toEqual({ user: { name: 'user 8' } });
  });

  it('keeps no value for a route the server preloaded nothing for', async () => {
    const router = await start('/users/7?tab=posts', { ...TRANSFER, preloads: [null] });

    expect(router.preloaded()).toEqual({});
    expect(preload).not.toHaveBeenCalled();
  });

  it('shows the routes the server matched, running no guard, for a table preloading nothing', async () => {
    const routes: Route[] = [{ path: '', component: HomePage }, { path: 'account', component: UserPage, canActivate: [guard] }];
    const router = await start('/account', { base: '/', path: '/account', search: '', records: [1], preloads: [null] }, undefined, provideRouter(routes, withGuards()));

    expect(router.matches()).toEqual([routes[1]]);
    expect(guard).not.toHaveBeenCalled();
  });

  it('guards the first URL as any when the transfer is not the one of this URL, its table or its history entry', async () => {
    const cases: [string, unknown, unknown?][] = [
      ['/users/7?tab=posts', undefined],
      ['/users/7?tab=posts', TRANSFER, { from: 'list' }],
      ['/users/7?tab=posts', { ...TRANSFER, base: '/shop/' }],
      ['/users/8?tab=posts', TRANSFER],
      ['/users/7', TRANSFER],
      ['/users/7?tab=posts', { ...TRANSFER, records: [5] }],
      ['/users/7?tab=posts', { ...TRANSFER, records: [0] }]
    ];
    for (const [path, transfer, data] of cases) {
      const router = await start(path, transfer, data);
      expect(guard).toHaveBeenCalledTimes(1);
      expect(router.preloaded()).toEqual({ user: { name: `user ${router.params()['id']}` } });
      disposeProviders(document);
      resetRoot();
      guard.mockClear();
    }
  });

  it('guards the first URL in an application not rendered on the server, whose bundle reads no transfer', async () => {
    flags.hydration = false;
    const router = await start('/users/7?tab=posts', TRANSFER);
    expect(guard).toHaveBeenCalledTimes(1);
    expect(router.preloaded()).toEqual({ user: { name: 'user 7' } });
  });
});
