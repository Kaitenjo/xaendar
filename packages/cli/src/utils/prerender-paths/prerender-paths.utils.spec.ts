import { describe, expect, it } from 'vitest';
import { findPrerenderPaths, hasNotFoundRoute } from './prerender-paths.utils';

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
      skipped: ['/users/:id/settings', '/tags/:tag']
    });
  });

  it('names the pattern whose parameters lack a segment', async () => {
    await expect(findPrerenderPaths([{ path: 'users/:id' }], { '/users/:id': () => [{ name: 'x' }] })).rejects.toThrow("prerenderParams['/users/:id'] gives parameters without id: give the string of each :name segment of the pattern");
  });
});

describe('hasNotFoundRoute()', () => {
  it('tells whether the first level holds a ** route', () => {
    expect(hasNotFoundRoute(ROUTES)).toBe(true);
    expect(hasNotFoundRoute([{ path: 'admin', children: [{ path: '**' }] }, null, { path: 'files/**' }])).toBe(false);
  });
});
