import { describe, expect, it } from 'vitest';
import { findPrerenderPaths } from './prerender-paths.utils';

const ROUTES = [
  { path: '' },
  { path: 'about' },
  { path: 'old', redirectTo: '/about' },
  { path: 'users/:id', children: [{ path: 'posts/:post' }, { path: 'settings' }] },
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
    expect(await findPrerenderPaths(routes, {})).toEqual({ paths: ['/', '/shop', '/shop/list'], skipped: [], notFound: [] });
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
