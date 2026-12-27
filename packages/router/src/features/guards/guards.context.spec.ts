// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { beforeAll, describe, expect, it } from 'vitest';
import { guardContext, startRouter } from '../../testing';
import type { GuardContext } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import { withPreloads } from '../preloads/preloads.feature';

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
    using app = await startRouter([home, layout], { features: [withPreloads()] });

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
