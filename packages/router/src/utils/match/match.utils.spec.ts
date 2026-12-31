import { describe, expect, it } from 'vitest';
import { compileRoutes } from '../../models/route-record/route-record.model';
import type { RouteMatch } from '../../types/route-match.type';
import type { Route } from '../../types/route.type';
import { encodePath, fromRoot, matchGuarded, matchRoutes, NO_MATCH, pathUnder, Redirection } from './match.utils';

class Page extends EventTarget {}

/**
 * Matches a path against routes, returning the paths of the routes matched and the parameters.
 *
 * @param routes - The routes.
 * @param path - The path.
 * @returns The paths of the routes matched, outermost first, and the parameters.
 */
function match(routes: readonly Route[], path: string): { paths: string[], params: Record<string, string> } {
  const { records, params } = matchRoutes(compileRoutes(routes), path);
  return { paths: records.map(record => record.route.path), params };
}

const component = Page as unknown as CustomElementConstructor;

describe('matchRoutes', () => {
  it('matches the empty path with the empty route, whatever the slashes', () => {
    const routes = [{ path: '', component }, { path: 'users', component }];
    expect(match(routes, '/')).toEqual({ paths: [''], params: {} });
    expect(match(routes, '')).toEqual({ paths: [''], params: {} });
    expect(match(routes, '/users/')).toEqual({ paths: ['users'], params: {} });
  });

  it('tries the routes in the order of the table', () => {
    const routes = [{ path: 'users/new', component }, { path: 'users/:id', component }];
    expect(match(routes, '/users/new').paths).toEqual(['users/new']);
    expect(match(routes, '/users/7')).toEqual({ paths: ['users/:id'], params: { id: '7' } });
  });

  it('decodes the parameters, keeping an invalid encoding as it is', () => {
    const routes = [{ path: 'files/:name/:part', component }];
    expect(match(routes, '/files/a%20b/%E0%A4%A').params).toEqual({ name: 'a b', part: '%E0%A4%A' });
  });

  it('matches a static segment written with the characters the browser encodes in a path', () => {
    const routes = [{ path: 'über-uns/:id', component }, { path: 'a b/"c"', component }, { path: 'caf%C3%A9', component }, { path: ':名', component }];
    expect(match(routes, '/%C3%BCber-uns/7')).toEqual({ paths: ['über-uns/:id'], params: { id: '7' } });
    expect(match(routes, '/a%20b/%22c%22').paths).toEqual(['a b/"c"']);
    expect(match([{ path: 'a^b|c', component }], '/a%5Eb%7Cc').paths).toEqual(['a^b|c']);
    expect(match(routes, '/caf%C3%A9').paths).toEqual(['caf%C3%A9']);
    expect(match(routes, '/x')).toEqual({ paths: [':名'], params: { 名: 'x' } });
  });

  it('matches a static segment whatever the valid spelling of the URL', () => {
    const routes = ['über', 'a+b', '@me', 'my-page', 'at 7:30', 'c%2Fd', '100%25'].map(path => ({ path, component }));
    const matched = (path: string): string | undefined => match(routes, fromRoot(path)).paths[0];
    expect(['/%c3%bcber', '/%C3%BCber', '/a%2Bb', '/a%2bb', '/%40me', '/my%2Dpage', '/at%207%3A30', '/c%2fd', '/100%25'].map(matched))
      .toEqual(['über', 'über', 'a+b', 'a+b', '@me', 'my-page', 'at 7:30', 'c%2Fd', '100%25']);
    expect(['/c/d', '/a%20b', '/100'].map(matched)).toEqual([undefined, undefined, undefined]);
  });

  it('writes one spelling of each character, encoded or as a browser leaves it in a path', () => {
    for (let code = 33; code < 127; code++) {
      const character = String.fromCharCode(code);
      if (!'/\\?#%'.includes(character)) {
        const encoded = `a%${code.toString(16)}`;
        expect([character, encodePath(encoded)]).toEqual([character, encodePath(new URL(`http://x/a${character}`).pathname.slice(1))]);
      }
    }
  });

  it('reads a % encoding nothing as the character', () => {
    expect(match([{ path: 'sale-50%', component }], fromRoot('/sale-50%25')).paths).toEqual(['sale-50%']);
    expect(match([{ path: 'sale-50%', component }], fromRoot('/sale-50%')).paths).toEqual(['sale-50%']);
    expect(match([{ path: ':name', component }], fromRoot('/caff%C3%A8 50%')).params).toEqual({ name: 'caffè 50%' });
    // never decoded twice
    expect(encodePath('a%%32F%4%30')).toBe('a%252F%2540');
    expect(encodePath(encodePath('a%%32F%2540'))).toBe('a%252F%2540');
  });

  it('keeps encoded what would change the meaning of a path', () => {
    expect(encodePath('a%2fb%3Fc%23d%25e%5c')).toBe('a%2Fb%3Fc%23d%25e%5C');
    // a segment written so is the text itself, neither a parameter nor a wildcard
    const routes = [{ path: '%3Aid', component }, { path: 'files/%2a%2A', component }];
    expect(match(routes, '/42').paths).toEqual([]);
    expect(match(routes, fromRoot('/%3aid'))).toEqual({ paths: ['%3Aid'], params: {} });
    expect(match(routes, '/files/a').paths).toEqual([]);
    expect(match(routes, fromRoot('/files/%2A%2a')).paths).toEqual(['files/%2a%2A']);
  });

  it('keeps a path holding half a surrogate pair as it is written', () => {
    expect(encodePath('a\uD800b')).toBe('a\uD800b');
    expect(match([{ path: 'a\uD800', component }], '/a').paths).toEqual([]);
  });

  it('matches no route when segments are left or missing', () => {
    const routes = [{ path: 'users/:id', component }];
    expect(match(routes, '/users')).toEqual({ paths: [], params: {} });
    expect(match(routes, '/users/1/edit')).toEqual({ paths: [], params: {} });
    expect(match(routes, '/posts/1')).toEqual({ paths: [], params: {} });
  });

  it('matches every segment left with **', () => {
    const routes = [{ path: '', component }, { path: '**', component }];
    expect(match(routes, '/a/b/c').paths).toEqual(['**']);
    expect(match([{ path: 'docs/**', component }], '/docs').paths).toEqual(['docs/**']);
  });

  it('gives the segments a ** matched as the parameter **, decoded, empty for none', () => {
    const routes: Route[] = [{ path: 'docs', children: [{ path: ':version/**', component }] }, { path: '**', component }];
    expect(match(routes, '/docs/v2/guide/getting%20started').params).toEqual({ version: 'v2', '**': 'guide/getting started' });
    expect(match(routes, '/docs/v2').params).toEqual({ version: 'v2', '**': '' });
    expect(match(routes, '/a/b%2Fc/%E0').params).toEqual({ '**': 'a/b/c/%E0' });
  });

  it('matches the nested routes, the parameters of every level merged, the innermost winning', () => {
    const routes: Route[] = [
      {
        path: 'teams/:id',
        component,
        children: [
          { path: '', component },
          { path: 'members/:id/:member', component }
        ]
      }
    ];
    expect(match(routes, '/teams/a')).toEqual({ paths: ['teams/:id', ''], params: { id: 'a' } });
    expect(match(routes, '/teams/a/members/b/c')).toEqual({ paths: ['teams/:id', 'members/:id/:member'], params: { id: 'b', member: 'c' } });
  });

  it('matches a route with nested routes alone when no segment is left and none of them matches it', () => {
    const routes: Route[] = [{ path: 'admin', component, children: [{ path: 'logs', component }] }];
    expect(match(routes, '/admin').paths).toEqual(['admin']);
    expect(match(routes, '/admin/logs').paths).toEqual(['admin', 'logs']);
  });

  it('goes on with the next route when the nested routes of one do not match the segments left', () => {
    const routes: Route[] = [
      { path: 'admin', component, children: [{ path: 'logs', component }] },
      { path: 'admin/:section', component }
    ];
    expect(match(routes, '/admin/users')).toEqual({ paths: ['admin/:section'], params: { section: 'users' } });
  });

  it('matches a route showing no element, whose nested routes are shown by the outlet of its depth', () => {
    const routes: Route[] = [{ path: 'shop', children: [{ path: ':item', component }] }];
    expect(match(routes, '/shop/hat')).toEqual({ paths: ['shop', ':item'], params: { item: 'hat' } });
  });

  it('ends on the route redirecting the whole path, never on one after it', () => {
    const routes: Route[] = [{ path: 'old/:id', redirectTo: '/new/:id' }, { path: '**', component }];
    expect(match(routes, '/old/1')).toEqual({ paths: ['old/:id'], params: { id: '1' } });
    expect(match(routes, '/old/1/a').paths).toEqual(['**']);
  });
});

describe('matchGuarded', () => {
  it('asks the visitor of the routes with canMatch guards, trying the next one it refuses, at once', () => {
    const guard = () => true;
    const records = compileRoutes([{ path: 'a/:id', canMatch: [guard] }, { path: 'a/:id', component }]);
    const visited: [string, Record<string, string>][] = [];
    const result = matchGuarded(records, '/a/1', (record, levels) => (visited.push([record.route.path, { ...levels.at(-1) }]), false));
    expect(result).toEqual({ records: [records[1]], levels: [{ id: '1' }], params: { id: '1' } });
    expect(visited).toEqual([['a/:id', { id: '1' }]]);
  });

  it('never asks the visitor of a route without nested routes for a path longer than its segments', () => {
    const records = compileRoutes([{ path: '', canMatch: [() => true], component }, { path: ':lang', children: [{ path: 'a', component }] }]);
    const visited: string[] = [];
    const result = matchGuarded(records, '/it/a', record => (visited.push(record.route.path), true));
    expect(result).toEqual({ records: [records[1], records[1].children[0]], levels: [{ lang: 'it' }, { lang: 'it' }], params: { lang: 'it' } });
    expect(visited).toEqual([]);
    expect(matchGuarded(records, '/', record => (visited.push(record.route.path), true))).toEqual({ records: [records[0]], levels: [{}], params: {} });
    expect(visited).toEqual(['']);
  });

  it('gives the parameters down to each route, the ones of the routes below apart whatever their names', () => {
    const records = compileRoutes([{ path: 'accounts/:id', children: [{ path: 'invoices', children: [{ path: ':id/**', component }] }] }]);
    const { levels, params } = matchRoutes(records, '/accounts/1/invoices/7/a/b');
    expect(levels).toEqual([{ id: '1' }, { id: '1' }, { 'id': '7', '**': 'a/b' }]);
    expect(params).toEqual({ 'id': '7', '**': 'a/b' });
  });

  it('waits for a visitor answering later', async () => {
    const records = compileRoutes([{ path: 'a', canMatch: [() => true], children: [{ path: 'b', canMatch: [() => true] }] }]);
    const result = matchGuarded(records, '/a/b', () => Promise.resolve(true));
    expect(result).toBeInstanceOf(Promise);
    expect((await result as RouteMatch).records).toEqual([records[0], records[0].children[0]]);
    expect(await matchGuarded(records, '/c', () => Promise.resolve(true))).toBe(NO_MATCH);
  });

  it('ends on the redirect a visitor answers, or a redirect route matching the whole path', () => {
    const records = compileRoutes([{ path: 'x', canMatch: [() => '/y'] }, { path: 'p/:id', redirectTo: '/users/:id/:missing' }]);
    expect(matchGuarded(records, '/x', () => '/y')).toEqual(new Redirection('/y', false));
    expect(matchGuarded(records, '/p/a%2Fb')).toEqual(new Redirection('/users/a%2Fb/', true));
    expect(matchGuarded(records, '/p/1/2')).toBe(NO_MATCH);
  });

  it('puts the rest of a ** into the redirectTo holding one, as the URL writes it', () => {
    const records = compileRoutes([
      { path: 'old/:section/**', redirectTo: '/new/**/in/:section?from=old' },
      { path: 'blog/**', redirectTo: 'news/**' },
      { path: 'gone/**', redirectTo: '/**bold**/x' },
      { path: 'plain', redirectTo: '/**' }
    ]);
    expect(matchGuarded(records, '/old/a/b/c%2F..%2Fd')).toEqual(new Redirection('/new/b/c%2F..%2Fd/in/a?from=old', true));
    expect(matchGuarded(records, '/blog/2026/first')).toEqual(new Redirection('news/2026/first', true));
    expect(matchGuarded(records, '/blog')).toEqual(new Redirection('news/', true));
    expect(matchGuarded(records, '/gone/a')).toEqual(new Redirection('/**bold**/x', true));
    expect(matchGuarded(records, '/plain')).toEqual(new Redirection('/', true));
  });
});

describe('fromRoot', () => {
  it('gives one slash in front, encoding the path as a browser does', () => {
    expect(['', 'users/42', '/evil.example/x', '//evil.example//x/', 'a^b'].map(fromRoot)).toEqual(['/', '/users/42', '/evil.example/x', '/evil.example//x/', '/a%5Eb']);
  });
});

describe('pathUnder', () => {
  it('reads the path under a base, with or without its last slash, whatever the spelling of both', () => {
    expect(['/app/users/1', '/app/', '/app', '/%61pp//x'].map(path => pathUnder('/app/', path))).toEqual(['/users/1', '/', '/', '/x']);
    expect(pathUnder('/%E6%97%A5/', '/%e6%97%a5/a')).toBe('/a');
    expect(pathUnder('/a%2Bb/', '/a+b')).toBe('/');
    expect(['/', '/apple', '/x/app/'].map(path => pathUnder('/app/', path))).toEqual([undefined, undefined, undefined]);
  });
});
