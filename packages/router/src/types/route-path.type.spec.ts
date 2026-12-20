import { describe, expect, it } from 'vitest';
import { defineRoutes } from '../utils/define-routes/define-routes.utils';
import type { CanActivate, CanDeactivate, CanMatch } from './guard.type';
import type { Preload } from './preload.type';
import type { ActiveTarget, RouteParams, RoutePattern, RouteTarget } from './route-path.type';
import type { Route } from './route.type';
import type { RouteTitle } from './title-context.type';

const Page = class {} as unknown as CustomElementConstructor;
const routes = defineRoutes([
  { path: '', component: Page },
  { path: ':lang', children: [{ path: '' }, { path: 'guide/intro', component: Page }, { path: 'reference/api/:package/:symbol', component: Page }, { path: 'files/**', component: Page }, { path: '**', component: Page }] },
  { path: '/users/:id/', component: Page, children: [{ path: '' }, { path: 'edit', component: Page }] },
  { path: 'shop/**', component: Page },
  { path: 'old', redirectTo: '/users/1' },
  { path: '**', component: Page }
]);
type Routes = typeof routes;

/** Calls the function a router method stands for, with the target inferred as its literal. */
function navigate<const Target extends string>(target: RouteTarget<Target, Routes>): string {
  return target;
}

function isActive<const Target extends string>(target: ActiveTarget<Target, Routes>): string {
  return target;
}

describe('RoutePattern', () => {
  it('joins the paths of the routes from the root, the routes holding nested routes and the redirects included, leaving out the patterns matching every path', () => {
    // the table the types read: the routes as written
    expect(routes.map(({ path }) => path)).toEqual(['', ':lang', '/users/:id/', 'shop/**', 'old', '**']);
    const patterns: Array<RoutePattern<Routes>> = ['', ':lang', ':lang/guide/intro', ':lang/reference/api/:package/:symbol', ':lang/files/**', 'users/:id', 'users/:id/edit', 'shop/**', 'old'];
    // @ts-expect-error a pattern matching every path is left out
    const catchAll: RoutePattern<Routes> = ':lang/**';
    expect([...patterns, catchAll]).toHaveLength(10);
  });

  it('is string for a table whose paths are computed', () => {
    const computed: Array<RoutePattern<readonly Route[]>> = ['anything'];
    expect(computed).toHaveLength(1);
  });
});

describe('RouteParams', () => {
  it('names the parameters of a path, and gives any record for a string', () => {
    const params: RouteParams<':lang/users/:id/files/**'> = { lang: 'en', id: '1', '**': 'a/b' };
    // @ts-expect-error a parameter the path does not give
    const missing: RouteParams<'users/:id'> = { lang: 'en' };
    const any: RouteParams<string> = { whatever: 'x' };
    expect([params, missing, any]).toHaveLength(3);
  });
});

describe('RouteTarget', () => {
  it('accepts a target matching a route, with or without its slashes, query and fragment', () => {
    const id = String(1);
    expect([
      navigate('/'),
      navigate('/en'),
      navigate('en/guide/intro/'),
      navigate('/en/guide/intro?tab=1#top'),
      navigate('/en/reference/api/core/signal'),
      navigate('/en/files/a/b/c'),
      navigate(`/users/${id}`),
      navigate(`/users/${id}/edit`),
      navigate('/shop/x/y'),
      navigate('/old'),
      navigate('/users//1')
    ]).toHaveLength(11);
  });

  it('never checks a string, a relative target nor the targets of a table not registered or computed', () => {
    const computed = String('/nope');
    const unregistered = <const Target extends string>(target: RouteTarget<Target>): string => target;
    const dynamic = <const Target extends string>(target: RouteTarget<Target, readonly Route[]>): string => target;
    expect([navigate(computed), navigate(''), navigate('.'), navigate('..'), navigate('./edit'), navigate('../x?y'), navigate('?tab=2'), navigate('#bio'), unregistered('/nope'), dynamic('/nope')]).toHaveLength(10);
  });

  it('refuses a target matching no route', () => {
    const id = String(1);
    // @ts-expect-error no route
    navigate('/en/nope');
    // @ts-expect-error no route: a static segment is compared whole
    navigate('/en/guide/intr');
    // @ts-expect-error no route below the page of a user but edit
    navigate(`/users/${id}/delete`);
    // @ts-expect-error a computed segment never matches a static one
    navigate(`/${id}/guide/intro/x`);
    // @ts-expect-error a route without nested routes matches its whole path only
    navigate('/old/x');
    expect(id).toBe('1');
  });
});

describe('ActiveTarget', () => {
  it('accepts the beginning of a route', () => {
    expect([isActive('/en/reference'), isActive('/users'), isActive('/en/guide/intro')]).toHaveLength(3);
    // @ts-expect-error nothing begins so
    isActive('/users/1/nope');
  });
});

describe('the callbacks of a route typed by its path', () => {
  it('types the parameters of a guard, a preload and a title, accepted in the routes', () => {
    const USER = ':lang/users/:id';
    const user: Preload<string, typeof USER> = ({ params }) => `${params.lang} ${params.id}`;
    const allowed: CanActivate<typeof USER> = ({ params }) => params.id !== '0';
    const matched: CanMatch<typeof USER> = ({ params }) => params.lang === 'en';
    const left: CanDeactivate<HTMLElement, typeof USER> = (_element, { from, params }) => from.params.id !== params.id;
    const title: RouteTitle<typeof USER> = ({ params }) => params.id;
    // @ts-expect-error a parameter the path does not give
    const wrong: Preload<string, typeof USER> = ({ params }) => params.name;
    const table = defineRoutes([{ path: USER, component: Page, preload: { user, wrong }, canActivate: [allowed], canMatch: [matched], canDeactivate: [left], title }]);
    expect(table).toHaveLength(1);
  });
});
