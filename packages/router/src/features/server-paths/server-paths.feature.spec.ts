// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Router } from '../../models/router/router.model';
import { FakeNavigation, startRouter } from '../../testing';
import type { Route } from '../../types/route.type';
import { prefetch } from '../../utils/prefetch/prefetch.utils';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { withGuards } from '../guards/guards.feature';
import { withServerPaths } from './server-paths.feature';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class MissingPage extends HTMLElement {}

let navigation: FakeNavigation;

beforeAll(() => {
  loadSignals();
  customElements.define('server-paths-home-page', HomePage);
  customElements.define('server-paths-missing-page', MissingPage);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
});

describe('withServerPaths()', () => {
  it('leaves to the browser the navigations to the paths the server answers, matched whole, and routes the others', async () => {
    navigation = new FakeNavigation(`${ORIGIN}/`);
    (globalThis as { navigation?: unknown }).navigation = navigation;
    await provideRoot(provideRouter([{ path: '', component: HomePage }, { path: '**', component: MissingPage }], withServerPaths('logout', '/auth/**', 'reports/:id/export')));
    const router = inject(document, Router);

    for (const path of ['/logout', '/logout?next=%2F', '/auth/callback/google', '/reports/42/export']) {
      navigation.intercepted = undefined;
      void router.navigate(path);
      expect(navigation.intercepted, path).toBeUndefined();
      expect(router.path()).toBe('/');
    }

    for (const path of ['/logout/now', '/reports/42', '/authors']) {
      expect(await router.navigate(path), path).toBe('done');
      expect(router.path()).toBe(path);
      expect(router.matches()[0].component).toBe(MissingPage);
    }
  });

  it('loads no route ahead for a link to one of them', async () => {
    const load = vi.fn(() => Promise.resolve(MissingPage));
    using app = await startRouter([{ path: '', component: HomePage }, { path: '**', load }], { features: [withServerPaths('logout')] });

    await prefetch(app.router, '/logout');
    await prefetch(app.router, new URL('/logout?next=%2F', location.origin));
    expect(load).not.toHaveBeenCalled();

    await prefetch(app.router, '/nowhere');
    expect(load).toHaveBeenCalledOnce();
  });

  it('loads as a document the one a guard or a `redirectTo` leads to, by a link, a move in the history and the first URL', async () => {
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => {});
    const replace = vi.spyOn(location, 'replace').mockImplementation(() => {});
    const missing = vi.fn(() => true);
    let signed = false;
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'account', component: HomePage, canActivate: [({ url }) => signed || `/auth/login?next=${url}`] },
      { path: 'old', redirectTo: '/older' },
      { path: 'older', redirectTo: '/auth/login' },
      { path: '**', component: MissingPage, canActivate: [missing] }
    ];
    const features = [withServerPaths('auth/**'), withGuards()];
    {
      using app = await startRouter(routes, { features });
      expect(await app.router.navigate('/account', { data: 'kept' })).toBe('redirected');
      expect(assign).toHaveBeenLastCalledWith(`${ORIGIN}/auth/login?next=%2Faccount`);
      expect(await app.router.navigate('/old?tab=a#top')).toBe('redirected');
      expect(assign).toHaveBeenLastCalledWith(`${ORIGIN}/auth/login?tab=a#top`);
      expect(await app.router.navigate('/old', { replace: true })).toBe('redirected');
      expect(replace).toHaveBeenLastCalledWith(`${ORIGIN}/auth/login`);
      expect(app.router.path()).toBe('/');

      signed = true;
      expect(await app.router.navigate('/account')).toBe('done');
      await app.router.navigate('/');
      signed = false;
      replace.mockClear();
      app.navigation.traverse(1);
      await vi.waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/auth/login?next=%2Faccount`));
      expect(app.router.path()).toBe('/');
    }

    replace.mockClear();
    using app = await startRouter(routes, { url: '/account', features });
    expect(replace).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/auth/login?next=%2Faccount`);
    expect(app.router.matches()).toEqual([]);
    expect(missing).not.toHaveBeenCalled();
  });
});
