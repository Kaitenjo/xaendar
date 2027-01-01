// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { PREFETCH, Router } from '../../models/router/router.model';
import type { GuardContext } from '../../types/guard.type';
import { startRouter } from '../../testing';
import type { Route } from '../../types/route.type';
import { prefetch } from './prefetch.utils';

class Page extends HTMLElement {}

beforeAll(() => {
  loadSignals();
  customElements.define('prefetch-page', Page);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('prefetch', () => {
  it('loads the classes of the lazy routes an URL matches, once, before a navigation asks for them', async () => {
    const layout = vi.fn(() => Promise.resolve(Page));
    const user = vi.fn(() => Promise.resolve(Page));
    const other = vi.fn(() => Promise.resolve(Page));
    using app = await startRouter([
      { path: '', component: Page },
      { path: 'users', load: layout, children: [{ path: ':id', load: user }] },
      { path: 'other', load: other }
    ]);

    await prefetch(app.router, '/users/42');
    expect(layout).toHaveBeenCalledTimes(1);
    expect(user).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();

    // the URL of a link, and the preloads asked of a router without guards
    await prefetch(app.router, new URL('/other?tab=1', location.origin), { preloads: true });
    expect(other).toHaveBeenCalledTimes(1);

    expect(await app.navigate('/users/42')).toBe('done');
    expect(layout).toHaveBeenCalledTimes(1);
    expect(user).toHaveBeenCalledTimes(1);
  });

  it('never rejects: for a target or an URL out of the application, a route failing to load, no route', async () => {
    const failing = vi.fn(() => Promise.reject(new Error('offline')));
    using app = await startRouter([{ path: '', component: Page }, { path: 'lazy', load: failing }]);

    await expect(prefetch(app.router, 'https://elsewhere.example/x')).resolves.toBeUndefined();
    await expect(prefetch(app.router, new URL('https://elsewhere.example/x'))).resolves.toBeUndefined();
    await expect(prefetch(app.router, '/lazy')).resolves.toBeUndefined();
    await expect(prefetch(app.router, '/nowhere')).resolves.toBeUndefined();
    expect(failing).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['for a reader saving data', { saveData: true, effectiveType: '4g' }, 0],
    ['on 2G', { saveData: false, effectiveType: '2g' }, 0],
    ['on a connection slower than 2G', { effectiveType: 'slow-2g' }, 0],
    ['on 3G', { saveData: false, effectiveType: '3g' }, 1],
    ['on 4G', { saveData: false, effectiveType: '4g' }, 1],
    ['where the browser tells nothing of the connection', undefined, 1]
  ])('loads ahead, or not, %s (%o): %i time(s)', async (_name, connection, times) => {
    const load = vi.fn(() => Promise.resolve(Page));
    using app = await startRouter([{ path: '', component: Page }, { path: 'lazy', load }]);
    vi.stubGlobal('navigator', { connection });

    await expect(prefetch(app.router, '/lazy')).resolves.toBeUndefined();
    expect(load).toHaveBeenCalledTimes(times);
  });

  it('loads nothing once the router is stopped', async () => {
    const load = vi.fn(() => Promise.resolve(Page));
    const app = await startRouter([{ path: '', component: Page }, { path: 'lazy', load }]);
    const { router } = app;
    app[Symbol.dispose]();

    expect(router[PREFETCH]('/lazy', false)).toBeUndefined();
    await prefetch(router, '/lazy', { preloads: true });
    expect(load).not.toHaveBeenCalled();
  });

  describe('with the preloads', () => {
    it('makes the routes preload their values, which the navigation to the URL takes', async () => {
      const load = vi.fn(() => Promise.resolve(Page));
      const user = vi.fn(({ params }: { params: Readonly<Record<string, string>> }) => Promise.resolve(`user ${params['id']}`));
      const canActivate = vi.fn(() => true);
      using app = await startRouter([
        { path: '', component: Page },
        { path: 'users/:id', load, preload: { user }, canMatch: [() => true], canActivate: [canActivate] }
      ], { features: [withPreloads()] });

      // the code alone without the option
      await prefetch(app.router, '/users/42');
      expect(load).toHaveBeenCalledTimes(1);
      expect(user).not.toHaveBeenCalled();

      await prefetch(app.router, '/users/42', { preloads: true });
      // asked again while they wait: nothing more
      await prefetch(app.router, new URL('/users/42', location.origin), { preloads: true });
      expect(user).toHaveBeenCalledTimes(1);
      expect(user.mock.calls[0][0]).toMatchObject({ url: '/users/42', path: '/users/42', navigationType: 'push', data: undefined, from: { path: '/' } });
      expect(canActivate).not.toHaveBeenCalled();

      expect(await app.navigate('/users/42')).toBe('done');
      expect(user).toHaveBeenCalledTimes(1);
      expect(canActivate).toHaveBeenCalledTimes(1);
      expect(app.router.preloaded()).toEqual({ user: 'user 42' });

      // taken once: from another page the routes preload again
      await app.navigate('/');
      expect(await app.navigate('/users/42')).toBe('done');
      expect(user).toHaveBeenCalledTimes(2);
    });

    it('leaves the routes shown their values, and takes values still loading', async () => {
      const layout = vi.fn(() => 'layout');
      let give!: (value: string) => void;
      const tab = vi.fn(() => new Promise<string>(resolve => {
        give = resolve;
      }));
      using app = await startRouter([
        { path: 'users', component: Page, preload: { layout }, children: [{ path: '', component: Page }, { path: 'tab', component: Page, preload: { tab } }] }
      ], { url: '/users', features: [withPreloads()] });
      expect(layout).toHaveBeenCalledTimes(1);

      const prefetched = prefetch(app.router, '/users/tab', { preloads: true });
      expect(layout).toHaveBeenCalledTimes(1);
      expect(tab).toHaveBeenCalledTimes(1);

      const navigated = app.navigate('/users/tab');
      give('posts');
      expect(await navigated).toBe('done');
      await prefetched;
      expect(tab).toHaveBeenCalledTimes(1);
      expect(app.router.preloaded()).toEqual({ layout: 'layout', tab: 'posts' });
    });

    it('calls the preloads again for a navigation with data, forced, to another query, from another page, matching other routes or too late', async () => {
      const value = vi.fn(() => Promise.resolve('value'));
      let admin = false;
      const routes: Route[] = [
        { path: '', component: Page },
        { path: 'about', component: Page },
        { path: 'page', component: Page, canMatch: [() => admin], preload: { value } },
        { path: 'page', component: Page, preload: { value } }
      ];
      using app = await startRouter(routes, { features: [withPreloads()] });
      const { router } = app;
      let calls = 0;
      const refetched = async (navigate: () => Promise<unknown>, back = true): Promise<void> => {
        await prefetch(router, '/page', { preloads: true });
        expect(value).toHaveBeenCalledTimes(++calls);
        await navigate();
        expect(value).toHaveBeenCalledTimes(++calls);
        if (back) {
          await app.navigate('/');
        }
      };

      await refetched(() => app.navigate('/page', { data: { from: 'list' } }));
      await refetched(() => app.navigate('/page', { force: true }));
      await refetched(() => app.navigate('/page?sort=name'));
      await refetched(async () => {
        await app.navigate('/about');
        await app.navigate('/page');
      });

      // the prefetch matched the route of the administrators, the navigation matches the other
      admin = true;
      await prefetch(router, '/page', { preloads: true });
      expect(value).toHaveBeenCalledTimes(++calls);
      admin = false;
      await app.navigate('/page');
      expect(value).toHaveBeenCalledTimes(++calls);
      await app.navigate('/');

      const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
      await prefetch(router, '/page', { preloads: true });
      expect(value).toHaveBeenCalledTimes(++calls);
      now.mockReturnValue(40_000);
      await app.navigate('/page');
      expect(value).toHaveBeenCalledTimes(++calls);
      await app.navigate('/');

      // too old, it is dropped by the next prefetch
      now.mockReturnValue(50_000);
      await prefetch(router, '/page', { preloads: true });
      now.mockReturnValue(90_000);
      await prefetch(router, '/about', { preloads: true });
      now.mockReturnValue(90_001);
      await app.navigate('/page');
      expect(value).toHaveBeenCalledTimes(calls += 2);
    });

    it('drops the values too old only, reading the clock as often whatever the values kept', async () => {
      const value = vi.fn(({ params }: { readonly params: Readonly<Record<string, string>> }) => Promise.resolve(params.id));
      using app = await startRouter([
        { path: '', component: Page },
        { path: 'items/:id', component: Page, preload: { value } }
      ], { features: [withPreloads()] });
      const now = vi.spyOn(performance, 'now');
      const readsFor = async (id: number, time: number): Promise<number> => {
        now.mockClear().mockReturnValue(time);
        await prefetch(app.router, `/items/${id}`, { preloads: true });
        return now.mock.calls.length;
      };

      const reads = await readsFor(0, 0);
      for (let id = 1; id < 20; id++) {
        expect(await readsFor(id, id * 1_000)).toBe(reads);
      }

      // 0 to 4 are older than 30 seconds: asked for again, they load again, and the others do not
      await readsFor(4, 34_500);
      await readsFor(5, 34_500);
      expect(value.mock.calls.slice(20).map(([{ params }]) => params.id)).toEqual(['4']);
    });

    it('lets the navigation call again a preload that failed, and show its error', async () => {
      let fail = true;
      const value = vi.fn(() => fail ? Promise.reject(new Error('down')) : 'value');
      const thrown = vi.fn((): string => {
        throw new Error('at once');
      });
      using app = await startRouter([
        { path: '', component: Page },
        { path: 'page', component: Page, preload: { value } },
        { path: 'thrown', component: Page, preload: { thrown } }
      ], { features: [withPreloads()] });

      await expect(prefetch(app.router, '/page', { preloads: true })).resolves.toBeUndefined();
      await expect(prefetch(app.router, '/thrown', { preloads: true })).resolves.toBeUndefined();
      fail = false;
      expect(await app.navigate('/page')).toBe('done');
      expect(value).toHaveBeenCalledTimes(2);
      expect(app.router.preloaded()).toEqual({ value: 'value' });

      await app.navigate('/');
      await prefetch(app.router, '/thrown', { preloads: true });
      await expect(app.navigate('/thrown')).rejects.toThrow('at once');
      expect(thrown).toHaveBeenCalledTimes(3);
    });

    it('gives up the values prefetched of a navigation superseded, and preloads nothing for a redirect', async () => {
      let give!: (value: string) => void;
      const slow = vi.fn(() => new Promise<string>(resolve => {
        give = resolve;
      }));
      const target = vi.fn(() => 'target');
      const load = vi.fn(() => Promise.resolve(Page));
      using app = await startRouter([
        { path: '', component: Page },
        { path: 'slow', component: Page, preload: { slow } },
        { path: 'lazy', load, children: [{ path: 'old', redirectTo: '/target' }] },
        { path: 'target', component: Page, preload: { target } }
      ], { features: [withPreloads()] });

      expect(app.router[PREFETCH]('/lazy/old', true)).toBeUndefined();
      expect(load).not.toHaveBeenCalled();
      expect(target).not.toHaveBeenCalled();

      const prefetched = prefetch(app.router, '/slow', { preloads: true });
      const first = app.router.navigate('/slow');
      const second = app.navigate('/target');
      give('late');
      await prefetched;
      expect(await first).toBe('cancelled');
      expect(await second).toBe('done');
      expect(app.router.path()).toBe('/target');
    });

    it('preloads nothing before the first page is shown', async () => {
      const target = vi.fn(() => Promise.resolve('target'));
      // the first URL still guarded: no page is shown yet
      const asked = vi.fn(({ inject }: GuardContext) => {
        void prefetch(inject(Router), '/target', { preloads: true });
        return true;
      });
      using early = await startRouter([{ path: '', component: Page, canActivate: [asked] }, { path: 'target', component: Page, preload: { target } }], { features: [withPreloads()] });
      expect(asked).toHaveBeenCalledTimes(1);
      expect(early.router.path()).toBe('/');
      expect(target).not.toHaveBeenCalled();
    });

    it('keeps no value there at once, and makes nothing depend on what it reads', async () => {
      const flag = new Signal.State(1);
      const now = vi.fn(() => `now ${flag.get()}`);
      const later = vi.fn(() => Promise.resolve('later'));
      using app = await startRouter([
        { path: '', component: Page },
        { path: 'now', component: Page, preload: { now } },
        { path: 'later', component: Page, preload: { later } }
      ], { features: [withPreloads()] });
      const kept = (app.router as unknown as { _prefetched: Map<string, unknown> })._prefetched;

      const reader = new Signal.Computed(() => {
        void prefetch(app.router, '/now', { preloads: true });
        void prefetch(app.router, '/later', { preloads: true });
        return true;
      });
      expect(reader.get()).toBe(true);
      expect(Signal.subtle.introspectSources(reader)).toEqual([]);
      expect(now).toHaveBeenCalledTimes(1);
      expect([...kept.keys()]).toEqual(['/later']);

      // the page shown changes: what was preloaded from the one left is dropped
      expect(await app.navigate('/now')).toBe('done');
      expect(now).toHaveBeenCalledTimes(2);
      expect(kept.size).toBe(0);

      await prefetch(app.router, '/later', { preloads: true });
      expect(kept.size).toBe(1);
      app.router[Symbol.dispose]();
      expect(kept.size).toBe(0);
    });

    it('gives up the values prefetched at a refresh, an error page shown included', async () => {
      let fail = false;
      const user = vi.fn(async ({ params }: GuardContext) => `user ${params.id}`);
      using app = await startRouter([
        { path: '', component: Page },
        { path: 'broken', component: Page, preload: { value: () => { if (fail) { throw new Error('down'); } return 1; } }, errorComponent: Page },
        { path: 'users/:id', component: Page, preload: { user } }
      ], { features: [withPreloads()] });

      await prefetch(app.router, '/users/2', { preloads: true });
      await app.router.refresh();
      await app.navigate('/users/2');
      expect(user).toHaveBeenCalledTimes(2);

      fail = true;
      await app.navigate('/broken');
      expect(app.router.error()).toBeInstanceOf(Error);
      await prefetch(app.router, '/users/3', { preloads: true });
      await app.router.refresh();
      await app.navigate('/users/3');
      expect(user).toHaveBeenCalledTimes(4);
    });

    it('calls no preload again for a navigation superseded while the values prefetched failed', async () => {
      let fail!: (error: Error) => void;
      const slow = vi.fn(() => new Promise<string>((_, reject) => {
        fail = reject;
      }));
      using app = await startRouter([
        { path: '', component: Page },
        { path: 'slow', component: Page, preload: { slow } },
        { path: 'other', component: Page }
      ], { features: [withPreloads()] });

      const prefetched = prefetch(app.router, '/slow', { preloads: true });
      const first = app.router.navigate('/slow');
      const second = app.navigate('/other');
      fail(new Error('down'));
      await prefetched;
      expect(await first).toBe('cancelled');
      expect(await second).toBe('done');
      expect(slow).toHaveBeenCalledTimes(1);
    });
  });
});
