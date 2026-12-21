// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { beforeAll, describe, expect, it } from 'vitest';
import { guardContext, startRouter } from '../../testing';
import type { GuardContext } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import { withGuards } from './guards.feature';

class Page extends HTMLElement {}

beforeAll(() => {
  loadSignals();
  customElements.define('guard-context-page', Page);
});

describe('the routes of the destination in a GuardContext', () => {
  it('gives every guard and preload the routes matched, and a canMatch the ones down to its route', async () => {
    const seen: Record<string, readonly Route[]> = {};
    const see = (name: string) => (context: GuardContext): true => {
      seen[name] = context.matches;
      // the same list whoever asks
      expect(context.matches).toBe(context.matches);
      return true;
    };
    const leaf: Route = { path: ':id', component: Page, canMatch: [see('leafMatch')], canActivate: [see('leafActivate')], preload: { value: see('leafPreload') } };
    const layout: Route = { path: 'users', component: Page, canMatch: [see('layoutMatch')], canActivate: [see('layoutActivate')], children: [leaf] };
    const home: Route = { path: '', component: Page, canDeactivate: [(_element, context) => see('homeDeactivate')(context)] };
    using app = await startRouter([home, layout], { features: [withGuards()] });

    expect(await app.navigate('/users/42')).toBe('done');
    expect(seen['layoutMatch']).toEqual([layout]);
    expect(seen['leafMatch']).toEqual([layout, leaf]);
    expect(seen['layoutActivate']).toEqual([layout, leaf]);
    expect(seen['leafActivate']).toBe(seen['layoutActivate']);
    expect(seen['leafPreload']).toBe(seen['layoutActivate']);
    // a guard of the page left reads where the navigation goes
    expect(seen['homeDeactivate']).toBe(seen['layoutActivate']);

    expect(await app.router.refresh()).toBe('done');
    expect(seen['leafPreload']).toEqual([layout, leaf]);
  });

  it('is the route of the context alone in the one of a spec, unless given', () => {
    const route: Route = { path: 'account' };
    expect(guardContext({ url: '/account' }).matches).toEqual([{ path: 'account' }]);
    expect(guardContext({ route }).matches).toEqual([route]);
    expect(guardContext({ route, matches: [{ path: '' }, route] }).matches).toHaveLength(2);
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
    using app = await startRouter(routes, { features: [withGuards()] });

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
    ], { features: [withGuards()] });

    await expect(app.navigate('/teams/users')).rejects.toBe(failure);
    await expect(asked[0]).rejects.toBe(failure);
  });
});
