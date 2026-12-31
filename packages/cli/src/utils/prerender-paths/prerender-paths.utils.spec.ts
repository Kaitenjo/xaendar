import { describe, expect, it } from 'vitest';
import { findPrerenderPaths } from './prerender-paths.utils';

const ROUTES = [
  { path: '' },
  { path: 'about' },
  { path: 'old', redirectTo: '/about' },
  { path: 'users/:id', component: class {}, children: [{ path: 'posts/:post' }, { path: 'settings' }] },
  { path: 'admin', children: [{ path: '' }, { path: 'logs/' }, { path: '**' }] },
  { path: 'tags/:tag' },
  { path: 'files/**', children: [{ path: 'raw' }] },
  { path: 'about' },
  { redirectTo: '/' },
  null,
  'about',
  { path: 'more', children: 'none' },
  { path: '**' }
];

describe('findPrerenderPaths()', () => {
  it('gives the path of every route, each once, the patterns filled with their parameters, never a ** route', async () => {
    const result = await findPrerenderPaths(ROUTES, {
      '/users/:id': () => [{ id: '1' }, { id: 'jane doe' }],
      '/users/:id/posts/:post': async () => [{ id: '1', post: 'a/b' }]
    });

    expect(result).toEqual({
      paths: ['/', '/about', '/old', '/users/1', '/users/jane%20doe', '/users/1/posts/a%2Fb', '/admin', '/admin/logs', '/more'],
      skipped: ['/users/:id/settings', '/tags/:tag'],
      notFound: ['/admin', '']
    });
  });

  it('gives no page to a group, a route holding nested routes alone, but the one of its nested route without path', async () => {
    const load = async (): Promise<unknown> => class {};
    const result = await findPrerenderPaths([
      { path: 'admin', children: [{ path: 'users', load }, { path: '**' }] },
      { path: 'account', children: [{ path: '', load }, { path: 'orders', load }] },
      { path: 'docs', load, children: [{ path: 'start', load }] },
      { path: ':lang', children: [{ path: '', children: [{ path: 'about', load }] }] },
      { path: 'empty', children: [] }
    ], { '/:lang/about': () => [{ lang: 'it' }] });

    expect(result).toEqual({
      paths: ['/admin/users', '/account', '/account/orders', '/docs', '/docs/start', '/it/about'],
      skipped: [],
      notFound: ['/admin']
    });
  });

  it.each([
    ['groups alone are there', [undefined, { path: 'help' }, { path: '', children: [{ path: '/', children: [{ path: 'about' }] }] }], ['/', '/help', '/about']],
    ['its page follows a group', [{ path: '', children: [{ path: 'about' }] }, { path: '' }], ['/about', '/']],
    ['its page asks to be left out', [{ path: '', prerender: false }, { path: '', children: [{ path: 'about' }] }], ['/about']],
    ['its page, nested in a group, asks to be left out', [{ path: '', children: [{ path: '', prerender: false }, { path: 'about' }] }], ['/about']]
  ])('gives the page of the root, in place of the template the build holds there, unless it asks to be left out: %s', async (_name, routes, paths) => {
    expect((await findPrerenderPaths(routes, {})).paths).toEqual(paths);
  });

  it('names the pattern whose parameters lack a segment', async () => {
    await expect(findPrerenderPaths([{ path: 'users/:id' }], { '/users/:id': () => [{ name: 'x' }] })).rejects.toThrow("prerenderParams['/users/:id'] gives parameters without id: give the string of each :name segment of the pattern");
  });
});

describe('the routes asking to be left out', () => {
  it('leaves out a route with prerender false, the routes nested in it and its ** route', async () => {
    const routes = [
      { path: '', prerender: true },
      { path: 'account', prerender: false, children: [{ path: 'orders' }, { path: '**' }] },
      { path: 'legacy', redirectTo: '/', prerender: false },
      { path: 'shop', children: [{ path: 'cart', prerender: false }, { path: 'list' }] },
      { path: '**', prerender: false }
    ];
    expect(await findPrerenderPaths(routes, {})).toEqual({ paths: ['/', '/shop/list'], skipped: [], notFound: [] });
  });
});

describe('the paths holding a ** route', () => {
  it('fills the patterns holding one, each path once, the root as an empty path', async () => {
    const routes = [
      { path: ':lang', children: [{ path: 'a' }, { path: '**' }, { path: '**' }] },
      { path: 'shop/:id', children: [{ path: '**' }] },
      { path: 'files/**' },
      { path: '**' }
    ];

    const result = await findPrerenderPaths(routes, { '/:lang': () => [{ lang: 'en' }, { lang: 'it' }] });
    expect(result.notFound).toEqual(['/en', '/it', '']);
    expect(result.skipped).toEqual(['/:lang/a', '/shop/:id']);
    expect((await findPrerenderPaths([{ path: 'admin', children: [{ path: 'x' }] }], {})).notFound).toEqual([]);
  });
});
