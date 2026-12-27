// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { withErrorComponent } from '../../features/error-component/error-component.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { startRouter } from '../../testing';
import type { Route } from '../../types/route.type';
import { matchedRoutes } from './matched-routes.utils';

class Page extends HTMLElement {}
class ErrorPage extends HTMLElement {}

beforeAll(() => {
  loadSignals();
  customElements.define('matched-page', Page);
  customElements.define('matched-error-page', ErrorPage);
});

describe('matchedRoutes', () => {
  const user: Route = {
    path: ':user',
    component: Page,
    preload: { user: ({ params }) => ({ name: `User ${params['user']}` }) },
    title: ({ params, query, preloaded }) => `${(preloaded['user'] as { name: string }).name} of ${String(preloaded['team'])} (${params['team']}${query['tab'] ? `, ${query['tab']}` : ''})`,
    children: [{ path: '', component: Page }, { path: 'files/**', component: Page, title: 'Files' }]
  };
  const team: Route = { path: 'teams/:team', component: Page, title: 'Team', preload: { team: ({ params }) => params['team'].toUpperCase() }, children: [user] };
  const routes: Route[] = [
    { path: '', component: Page, title: 'Home' },
    team,
    { path: 'broken', component: Page, errorComponent: ErrorPage, children: [{ path: 'page', component: Page, preload: { value: () => { throw new Error('down'); } } }] }
  ];

  it('gives each route of the page its path, its parameters, the values it preloaded and its title', async () => {
    using app = await startRouter(routes, { features: [withPreloads()] });
    expect(matchedRoutes(app.router)).toEqual([{ route: routes[0], path: '/', params: {}, preloaded: {}, title: 'Home' }]);

    await app.navigate('/teams/a%20b/7?tab=posts');
    const [first, second, third, ...rest] = matchedRoutes(app.router);
    expect(rest).toEqual([]);
    expect(first).toEqual({ route: team, path: '/teams/a%20b', params: { team: 'a b' }, preloaded: { team: 'A B' }, title: 'Team' });
    expect(second).toEqual({ route: user, path: '/teams/a%20b/7', params: { team: 'a b', user: '7' }, preloaded: { user: { name: 'User 7' } }, title: 'User 7 of A B (a b, posts)' });
    // a route without segment: the path of its parent, nothing preloaded, no title
    expect(third).toEqual({ route: user.children![0], path: '/teams/a%20b/7', params: { team: 'a b', user: '7' }, preloaded: {}, title: undefined });
    expect(Object.getPrototypeOf(second.params)).toBeNull();

    await app.navigate('/teams/x/7/files/a/b.txt');
    const files = matchedRoutes(app.router).at(-1)!;
    expect(files).toMatchObject({ path: '/teams/x/7/files/a/b.txt', params: { team: 'x', user: '7', '**': 'a/b.txt' }, title: 'Files' });
  });

  it('gives no route where none matches, and the routes down to the one showing an error page', async () => {
    using app = await startRouter(routes, { url: '/nowhere', features: [withPreloads(), withErrorComponent(ErrorPage)] });
    expect(matchedRoutes(app.router)).toEqual([]);

    expect(await app.navigate('/broken/page')).toBe('error');
    expect(matchedRoutes(app.router).map(level => level.path)).toEqual(['/broken']);
  });

  it('gives a level the parameter of its own segments when a level below names one alike', async () => {
    const table: Route[] = [{ path: 'users/:id', component: Page, title: ({ params }) => `User ${params['id']}`, children: [{ path: 'posts/:id', component: Page, title: ({ params }) => `Post ${params['id']}` }] }];
    using app = await startRouter(table, { url: '/users/1/posts/2' });

    expect(matchedRoutes(app.router).map(({ path, params, title }) => ({ path, params, title }))).toEqual([
      { path: '/users/1', params: { id: '1' }, title: 'User 1' },
      { path: '/users/1/posts/2', params: { id: '2' }, title: 'Post 2' }
    ]);
  });

  it('calls no title function while an error page is shown: the values it reads were not preloaded', async () => {
    const title = vi.fn(({ preloaded }: { preloaded: Readonly<Record<string, unknown>> }) => (preloaded['user'] as { name: string }).name);
    const table: Route[] = [
      { path: '', component: Page },
      { path: 'users/:id', component: Page, title, preload: { user: () => ({ name: 'Ada' }) }, children: [
        { path: 'edit', component: Page, title: 'Edit', errorComponent: ErrorPage, preload: { form: () => { throw new Error('down'); } } }
      ] }
    ];
    using app = await startRouter(table, { features: [withPreloads()] });

    expect(await app.navigate('/users/1/edit')).toBe('error');
    expect(matchedRoutes(app.router).map(level => level.title)).toEqual([undefined, 'Edit']);
    expect(title).not.toHaveBeenCalled();
  });
});
