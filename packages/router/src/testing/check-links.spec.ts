import { describe, expect, it } from 'vitest';
import type { Route } from '../types/route.type';
import { checkLinks } from './check-links';

class Page {}
const component = Page as unknown as CustomElementConstructor;

const routes: Route[] = [
  { path: '', component },
  { path: 'users', component, children: [{ path: ':id', component }, { path: 'new', component }] },
  { path: 'docs', component, children: [{ path: '**', component }] },
  { path: 'guarded', component, canMatch: [() => false] },
  { path: 'old', redirectTo: '/users/1' },
  { path: 'older', redirectTo: 'old' },
  { path: 'moved/:id', redirectTo: '/users/:id/missing' },
  { path: 'loop', redirectTo: '/loop2' },
  { path: 'loop2', redirectTo: '/loop' },
  { path: '**', component }
];

describe('checkLinks()', () => {
  it('finds nothing wrong with the links to the pages of the table, whatever their query and their fragment', () => {
    expect(checkLinks(routes, ['/', '', '/users', 'users/42?tab=posts#bio', '/users/new', '/docs/any/page', '//users', '/guarded', '/old', '/older'])).toEqual([]);
  });

  it('takes a link in any valid spelling of its URL', () => {
    expect(checkLinks([{ path: '@me', component }, { path: 'über', component }], ['/@me', '/%40me', '/über', '/%c3%bcber'])).toEqual([]);
  });

  it('skips what names no page of its own: a target of the page shown and an URL of another site', () => {
    expect(checkLinks([{ path: '', component }], ['?page=2', '#top', './edit', '../up', 'https://example.com/x', 'mailto:someone@example.com'])).toEqual([]);
  });

  it('resolves a redirect as the router does: from the root, from its own path with a dot segment', () => {
    const table: Route[] = [
      { path: 'old/page', redirectTo: 'login' },
      { path: 'old/other', redirectTo: './page' },
      { path: 'old/gone', redirectTo: '../nowhere' },
      { path: 'login', component },
      { path: '.well-known/security', component }
    ];
    expect(checkLinks(table, ['/old/page', '/old/other', '.well-known/security'])).toEqual([]);
    // a first segment starting with a dot is a path as any
    expect(checkLinks(table, ['/old/gone', '.wel-known/security']).map(({ kind, path }) => [kind, path])).toEqual([['unmatched', '/nowhere'], ['unmatched', '/.wel-known/security']]);
  });

  it('tells the links only the page not found takes, through the redirects too', () => {
    expect(checkLinks(routes, ['/abuot', '/users/1/2', '/moved/7'])).toEqual([
      { kind: 'not-found', target: '/abuot', path: '/abuot', message: '"/abuot": only the "**" route matches "/abuot", the page not found' },
      { kind: 'not-found', target: '/users/1/2', path: '/users/1/2', message: '"/users/1/2": only the "**" route matches "/users/1/2", the page not found' },
      { kind: 'not-found', target: '/moved/7', path: '/users/7/missing', message: '"/moved/7": only the "**" route matches "/users/7/missing", the page not found' }
    ]);
  });

  it('tells the links no route matches, and the ones whose redirects never end', () => {
    const table = routes.slice(0, -1);
    expect(checkLinks(table, ['/users/1', '/abuot', '/loop'])).toEqual([
      { kind: 'unmatched', target: '/abuot', path: '/abuot', message: '"/abuot": no route matches "/abuot"' },
      { kind: 'redirect', target: '/loop', path: '/loop2', message: '"/loop": its redirects never end, the last one to "/loop2"' }
    ]);
  });

  it('takes the paths left to the server as pages, through the redirects too, the others still told', () => {
    const table: Route[] = [
      { path: 'login', redirectTo: '/auth/login' },
      { path: 'print/:id', redirectTo: '/reports/:id/export' },
      { path: '**', component }
    ];
    const targets = ['/auth/login?next=%2F', 'logout', '/reports/7/export', '/login', '/print/7', '/reports/7', '/logout/now'];

    expect(checkLinks(table, targets, { serverPaths: ['logout', 'auth/**', '/reports/:id/export'] }).map(({ kind, target }) => [kind, target])).toEqual([
      ['not-found', '/reports/7'],
      ['not-found', '/logout/now']
    ]);
    expect(checkLinks(table, targets, {}).map(({ target }) => target)).toEqual(targets);
  });
});
