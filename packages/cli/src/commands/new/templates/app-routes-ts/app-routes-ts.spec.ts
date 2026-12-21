import { describe, expect, it } from 'vitest';
import { appRoutesTs, pageRoute } from './app-routes-ts';

describe('pageRoute()', () => {
  it('loads the module of the page when its route is shown', () => {
    expect(pageRoute('users/:id', 'user-page', './pages'))
      .toBe('{ path: \'users/:id\', load: async () => (await import(\'./pages/user-page/user-page.xd.component\')).UserPageComponent }');
  });

  it('escapes what would end the string of the path', () => {
    expect(pageRoute('it\'s\\', 'user-page', '.')).toContain('path: \'it\\\'s\\\\\',');
  });
});

describe('appRoutesTs()', () => {
  it('declares the home page at the root of a new project', () => {
    expect(appRoutesTs()).toBe(`import { defineRoutes } from '@xaendar/router';

export const routes = defineRoutes([
  { path: '', load: async () => (await import('./pages/home-page/home-page.xd.component')).HomePageComponent }
]);

declare module '@xaendar/router' {
  interface Register {
    readonly routes: typeof routes;
  }
}
`);
  });

  it('declares the routes given, one per line', () => {
    expect(appRoutesTs(['{ path: \'a\' }', '{ path: \'b\' }'])).toContain('defineRoutes([\n  { path: \'a\' },\n  { path: \'b\' }\n]);');
  });
});
