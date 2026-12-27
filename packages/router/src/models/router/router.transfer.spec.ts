// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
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
  it('shows the values the server preloaded at the first navigation, running its guards and no preload', async () => {
    const router = await start('/users/7?tab=posts#bio', TRANSFER);

    expect(router.path()).toBe('/users/7');
    expect(router.params()).toEqual({ id: '7' });
    expect(router.preloaded()).toEqual({ user: { name: 'server user 7' } });
    expect(router.matches()).toEqual([ROUTES[1]]);
    expect(guard).toHaveBeenCalledTimes(1);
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

  it('shows no page the guards refuse in the browser, whatever the server let in', async () => {
    guard.mockReturnValueOnce(false);
    const router = await start('/users/7?tab=posts', TRANSFER);

    expect(router.matches()).toEqual([]);
    expect(router.preloaded()).toEqual({});
  });

  it('waits for a guard answering later, whose services the root then reads', async () => {
    let user: string | undefined;
    guard.mockImplementationOnce((() => Promise.resolve().then(() => (user = 'Ada', true))) as unknown as () => boolean);
    const router = await start('/users/7?tab=posts', TRANSFER);

    expect(user).toBe('Ada');
    expect(router.preloaded()).toEqual({ user: { name: 'server user 7' } });
    expect(preload).not.toHaveBeenCalled();
  });

  it('preloads again for a route the guards of the browser choose in place of the one of the server', async () => {
    const other = vi.fn(() => 'other');
    const routes: Route[] = [
      { path: 'users/:id', component: HomePage, canMatch: [() => false], preload: { user: () => 'never' } },
      { path: 'users/:id', component: UserPage, preload: { user: other } }
    ];
    const router = await start('/users/7?tab=posts', { ...TRANSFER, records: [0] }, undefined, provideRouter(routes, withPreloads()));

    expect(router.matches()).toEqual([routes[1]]);
    expect(router.preloaded()).toEqual({ user: 'other' });
  });

  it('preloads the first URL as any when the transfer is not the one of this URL, its table or its history entry', async () => {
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
      expect(preload).toHaveBeenCalledTimes(1);
      expect(router.preloaded()).toEqual({ user: { name: `user ${router.params()['id']}` } });
      disposeProviders(document);
      resetRoot();
      preload.mockClear();
    }
  });

  it('preloads the first URL in an application not rendered on the server, whose bundle reads no transfer', async () => {
    flags.hydration = false;
    const router = await start('/users/7?tab=posts', TRANSFER);
    expect(preload).toHaveBeenCalledTimes(1);
    expect(router.preloaded()).toEqual({ user: { name: 'user 7' } });
  });
});
