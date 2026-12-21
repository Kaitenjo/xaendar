import { describe, expect, it } from 'vitest';
import type { CanDeactivate } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import { defineRoutes } from './define-routes.utils';

declare module '../../types/route-meta.type' {
  interface RouteMeta {
    readonly breadcrumb?: string;
  }
}

describe('defineRoutes', () => {
  it('returns the routes unchanged', () => {
    const routes = [{ path: 'a' }] as const;
    expect(defineRoutes(routes)).toBe(routes);
  });
});

describe('Route', () => {
  it('types the guards and the redirects', () => {
    type EditPage = HTMLElement & { readonly dirty: boolean };
    const EditPage = class {} as unknown as CustomElementConstructor;
    const leave: CanDeactivate<EditPage> = page => !page?.dirty;
    const routes: Route[] = [
      { path: 'edit', canDeactivate: [leave, element => element !== undefined], canActivate: [async ({ inject }) => !!inject], canMatch: [() => '/login'] },
      { path: 'old', redirectTo: '/new', canMatch: [() => ({ path: '/x', options: { replace: true } })] },
      // @ts-expect-error a redirect shows no element
      { path: 'bad', redirectTo: '/new', component: EditPage },
      // @ts-expect-error a redirect is never guarded when activated
      { path: 'bad', redirectTo: '/new', canActivate: [() => true] },
      { path: 'users/:id', preload: { user: ({ params, signal }) => fetch(`/api/${params.id}`, { signal }), id: ({ params }) => params.id } },
      // @ts-expect-error a redirect preloads nothing
      { path: 'bad', redirectTo: '/new', preload: { a: () => 1 } },
      { path: 'shop', errorComponent: EditPage, children: [{ path: 'item', component: EditPage }] },
      // @ts-expect-error a redirect shows no error page
      { path: 'bad', redirectTo: '/new', errorComponent: EditPage },
      { path: 'titled', title: ({ params, query, preloaded }) => `${params.id} ${query.tab} ${String(preloaded.user)}`, meta: { breadcrumb: 'Titled' } },
      // @ts-expect-error the meta of a route is the RouteMeta completed by the application
      { path: 'meta', meta: { unknown: true } },
      // @ts-expect-error a redirect has no title
      { path: 'bad', redirectTo: '/new', title: 'Bad' },
      { path: '**', component: EditPage, status: 404 },
      { path: 'moved', redirectTo: '/new', status: 301 },
      // @ts-expect-error the status of a redirect is one redirecting
      { path: 'bad', redirectTo: '/new', status: 404 },
      // @ts-expect-error a redirect answers no page, so no header of one
      { path: 'bad', redirectTo: '/new', headers: { 'Cache-Control': 'no-store' } },
      { path: 'cached', component: EditPage, headers: { 'Cache-Control': 'max-age=60' } }
    ];
    expect(routes).toHaveLength(16);
  });
});
