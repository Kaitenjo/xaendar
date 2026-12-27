// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { startRouter } from '../../testing';
import type { CanActivate } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import { prefetch } from '../../utils/prefetch/prefetch.utils';
import { withGuards } from '../guards/guards.feature';
import { withPreloads } from './preloads.feature';

class Page extends HTMLElement {}

beforeAll(() => {
  loadSignals();
  customElements.define('preloads-page', Page);
});

describe('withPreloads', () => {
  it.each([
    ['alone', [withPreloads()]],
    ['with withGuards()', [withGuards(), withPreloads()]]
  ])('%s, runs the guards and the redirects of the routes too, each once', async (_name, features) => {
    const calls: string[] = [];
    const allowed: CanActivate = () => (calls.push('guard'), true);
    using app = await startRouter([
      { path: '', component: Page },
      { path: 'users/:id', component: Page, canActivate: [allowed], preload: { user: ({ params }) => (calls.push('preload'), `user ${params.id}`) } },
      { path: 'me', redirectTo: '/users/1' },
      { path: 'private', component: Page, canActivate: [() => false] }
    ], { features });

    expect(await app.navigate('/me')).toBe('redirected');
    expect(app.router.path()).toBe('/users/1');
    expect(app.router.preloaded()).toEqual({ user: 'user 1' });
    expect(calls).toEqual(['guard', 'preload']);
    expect(await app.navigate('/private')).toBe('blocked');
  });
});

describe('a router with withGuards() alone', () => {
  it('has no value to refresh nor to prefetch, whose routes preload none', async () => {
    const guard = vi.fn<CanActivate>(() => true);
    const load = vi.fn(() => Promise.resolve(Page));
    using app = await startRouter([{ path: '', component: Page, canActivate: [guard] }, { path: 'lazy', load }], { features: [withGuards()] });

    expect(await app.router.refresh()).toBe('done');
    expect(guard).toHaveBeenCalledTimes(1);
    await prefetch(app.router, '/lazy', { preloads: true });
    expect(load).toHaveBeenCalledTimes(1);
    expect(app.router.preloaded()).toEqual({});
  });
});

describe('the values of the routes above in a preload', () => {
  it('gives a nested preload the values the routes above it preload, kept or loading, merged by key', async () => {
    let give!: (value: string) => void;
    const order: string[] = [];
    const routes: Route[] = [
      { path: '', component: Page },
      {
        path: 'teams/:team',
        component: Page,
        preload: { team: ({ params }) => `team ${params['team']}`, plan: () => new Promise<string>(resolve => {
          give = resolve;
        }) },
        children: [{
          path: 'users/:user',
          component: Page,
          preload: {
            // nothing above the first route preloading
            plan: () => 'own',
            user: async ({ params }, parent) => {
              order.push('user called');
              const above = await parent();
              order.push('parent given');
              return `${params['user']} of ${String(above['team'])} on ${String(above['plan'])}`;
            }
          },
          children: [{ path: 'posts', component: Page, preload: { posts: async (_context, parent) => Object.keys(await parent()).sort().join() } }]
        }]
      }
    ];
    using app = await startRouter(routes, { features: [withPreloads()] });

    const navigated = app.navigate('/teams/a/users/7/posts');
    await Promise.resolve();
    expect(order).toEqual(['user called']);
    give('pro');
    expect(await navigated).toBe('done');
    expect(order).toEqual(['user called', 'parent given']);
    // the innermost route wins for a key in `preloaded()`, as in what `parent()` gave the route below it
    expect(app.router.preloaded()).toEqual({ team: 'team a', plan: 'own', user: '7 of team a on pro', posts: 'plan,team,user' });

    // the routes above kept their values: given as they are
    expect(await app.navigate('/teams/a/users/8/posts')).toBe('done');
    expect(app.router.preloaded()['user']).toBe('8 of team a on pro');
  });

  it('rejects parent() with what a route above threw, without an unhandled rejection when nobody waits for it', async () => {
    const failure = new Error('down');
    const asked: Promise<unknown>[] = [];
    using app = await startRouter([
      { path: '', component: Page },
      {
        path: 'teams',
        component: Page,
        preload: { team: () => Promise.reject(failure) },
        children: [{ path: 'users', component: Page, preload: { user: (_context, parent) => {
          asked.push(parent());
          return 'user';
        } } }]
      }
    ], { features: [withPreloads()] });

    await expect(app.navigate('/teams/users')).rejects.toBe(failure);
    await expect(asked[0]).rejects.toBe(failure);
  });
});
