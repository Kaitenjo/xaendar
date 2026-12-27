import { describe, expect, it } from 'vitest';
import type { Route } from '../types/route.type';
import { checkRoutes } from './check-routes';

class Page {}
const component = Page as unknown as CustomElementConstructor;

describe('checkRoutes()', () => {
  it('finds nothing in a table every route of which is reached', () => {
    const routes: Route[] = [
      { path: '', component },
      { path: 'users/new', component },
      { path: 'users/:id', component, children: [{ path: '', component }, { path: 'posts/:post', component }] },
      // a layout without path, then another one: each matches the paths of its nested routes
      { path: '', children: [{ path: 'about', component }] },
      { path: '', children: [{ path: 'contact', component }] },
      // a guard may refuse: the next route is tried
      { path: 'admin', component, canMatch: [() => false] },
      { path: 'admin', component },
      { path: 'old/:id', redirectTo: '/users/:id' },
      { path: 'blog/**', redirectTo: '/news/**' },
      { path: 'docs', component, children: [{ path: ':page', component }] },
      { path: 'docs/intro/extra', component },
      { path: '**', component }
    ];

    expect(checkRoutes(routes)).toEqual([]);
  });

  it('tells the routes a route before them hides, once for the routes nested in them', () => {
    const first: Route = { path: 'users/:id', component };
    const all: Route = { path: 'files/**', component };
    const routes: Route[] = [
      first,
      { path: 'users/:name', component },
      { path: '/users/new/', component },
      { path: 'users/:id', component, children: [{ path: 'posts', component }] },
      all,
      { path: 'files/**', component },
      { path: 'files/:id', component, children: [{ path: 'x', component }, { path: 'x', component }] },
      { path: 'über', component },
      { path: '%C3%BCber', redirectTo: '/' }
    ];

    expect(checkRoutes(routes).map(({ kind, path, by, message }) => [kind, path, by, message])).toEqual([
      ['duplicate', '/users/:name', first, '"/users/:name": the same path as a route before it, which always matches first'],
      ['unreachable', '/users/new', first, '"/users/new": never reached, the route "/users/:id" before it matches every path it would'],
      ['duplicate', '/files/**', all, '"/files/**": the same path as a route before it, which always matches first'],
      ['unreachable', '/files/:id', all, '"/files/:id": never reached, the route "/files/**" before it matches every path it would'],
      ['duplicate', '/%C3%BCber', routes[7], '"/%C3%BCber": the same path as a route before it, which always matches first']
    ]);
  });

  it('checks the nested routes from their own level, with the path of the routes above', () => {
    const routes: Route[] = [
      { path: '', children: [{ path: 'a', component }, { path: 'a', component }] },
      { path: 'shop', component, children: [{ path: '**', component }, { path: 'cart', component }, { path: ':id', children: [{ path: '', component }] }] }
    ];

    expect(checkRoutes(routes).map(({ kind, path, route }) => [kind, path, route.path])).toEqual([
      ['duplicate', '/a', 'a'],
      ['unreachable', '/shop/cart', 'cart'],
      ['unreachable', '/shop/:id', ':id']
    ]);
  });

  it('tells a ** followed by segments and a redirectTo reading what its path does not give', () => {
    const routes: Route[] = [
      { path: 'files/**/raw', component },
      { path: 'shop/:shop', children: [
        { path: 'old/:id', redirectTo: '/shop/:shop/items/:id?ref=:id#:id' },
        { path: 'gone/:id', redirectTo: '/items/:item/**' },
        { path: 'moved/**', redirectTo: '../**' }
      ] }
    ];

    expect(checkRoutes(routes).map(({ kind, message }) => [kind, message])).toEqual([
      ['wildcard', '"/files/**/raw": the segments after "**" are never read, "**" takes the rest of the path'],
      ['redirect', '"/shop/:shop/gone/:id": its redirectTo "/items/:item/**" reads ":item", which its path does not give'],
      ['redirect', '"/shop/:shop/gone/:id": its redirectTo "/items/:item/**" reads "**", which its path does not give']
    ]);
  });

  it('tells a parameter named again by a nested route, or by the same path', () => {
    const routes: Route[] = [
      { path: 'accounts/:id', children: [{ path: 'invoices/:id', component }, { path: 'users/:user', component }] },
      { path: 'compare/:id/:id', component }
    ];

    expect(checkRoutes(routes).map(({ kind, path, message }) => [kind, path, message])).toEqual([
      ['repeated', '/accounts/:id/invoices/:id', '"/accounts/:id/invoices/:id": the parameter ":id" is named twice, router.params() gives the last one alone: give it another name'],
      ['repeated', '/compare/:id/:id', '"/compare/:id/:id": the parameter ":id" is named twice, router.params() gives the last one alone: give it another name']
    ]);
  });
});
