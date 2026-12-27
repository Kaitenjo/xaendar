import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ServerPage } from '../../types/server-page.type';
import { addCookies, cookiesFor } from './page-cookies.utils';

/**
 * A page answering a request with the cookies given, whose response has the headers given.
 */
function pageOf(cookie?: string, headers?: ServerPage['headers']): ServerPage {
  return { base: '/', signal: undefined, request: new Request('https://shop.example/shop/cart', { headers: cookie ? { cookie } : {} }), headers };
}

/**
 * A response setting the cookies given.
 */
function answer(...cookies: string[]): Response {
  return new Response('{}', { headers: cookies.map((cookie): [string, string] => ['Set-Cookie', cookie]) });
}

/**
 * The URL of the site with the path given.
 */
function from(path: string): URL {
  return new URL(path, 'https://shop.example');
}

afterEach(() => {
  vi.useRealTimers();
});

describe('addCookies()', () => {
  it('adds the cookies of a response as the API wrote them, with the path of the request in the ones naming none', () => {
    const page = pageOf();
    expect(addCookies(page, answer('session=2; Path=/; HttpOnly; Secure; SameSite=Lax', 'basket=1; HttpOnly', 'odd=1; Path=basket', 'bare'), from('/api/basket'), true, undefined)).toBe(true);
    expect(page.headers).toEqual({ 'set-cookie': ['session=2; Path=/; HttpOnly; Secure; SameSite=Lax', 'basket=1; HttpOnly; Path=/api', 'odd=1; Path=basket; Path=/api', 'bare; Path=/api'] });
    const top = pageOf();
    addCookies(top, answer('basket=1'), from('/basket'), true, undefined);
    expect(top.headers).toEqual({ 'set-cookie': ['basket=1; Path=/'] });
    // The page of a route no longer lets a cache keep the cookie
    top.headers!['cache-control'] = 'public';
    top.beforeSend!();
    expect(top.headers).toEqual({ 'cache-control': 'no-store', 'set-cookie': ['basket=1; Path=/'] });
  });

  it('adds them to the ones of the entry and of the routes, over the same cookie only', () => {
    const page = pageOf(undefined, { Vary: 'Cookie', 'Set-Cookie': ['session=1; Path=/', 'session=1; path=/admin', 'session=1; Path=/; Domain=.Example.com', 'seen=1'] });
    addCookies(page, answer('session=2; Path=/', 'seen=2; Path=/shop'), from('/api/me'), true, undefined);
    expect(page.headers).toEqual({ Vary: 'Cookie', 'Set-Cookie': ['session=1; path=/admin', 'session=1; Path=/; Domain=.Example.com', 'session=2; Path=/', 'seen=2; Path=/shop'] });
    const single = pageOf(undefined, { 'set-cookie': 'theme=dark' });
    addCookies(single, answer('session=2; Path=/; Domain=example.com'), from('/api/me'), true, undefined);
    expect(single.headers).toEqual({ 'set-cookie': ['theme=dark', 'session=2; Path=/; Domain=example.com'] });
  });

  it('adds none to a page others may receive, nor to one already sent', () => {
    for (const page of [pageOf(undefined, { 'cache-control': 'public' }), { ...pageOf(), request: undefined }, { ...pageOf(), sent: true }]) {
      const { headers } = page;
      expect(addCookies(page, answer('basket=1'), from('/api/basket'), true, undefined)).toBe(false);
      expect(page.headers).toBe(headers);
    }
  });

  it('adds, of the answer of another host, the cookies whose domain covers the site only', () => {
    const page = pageOf();
    expect(addCookies(page, answer('own=1; Path=/', 'other=1; Domain=api.example.com', 'near=1; Domain=ample.com'), from('/me'), false, 'https://shop.example.com')).toBe(false);
    expect(page.headers).toBeUndefined();
    expect(addCookies(page, answer('session=2; Path=/; Domain=.example.com', 'exact=1; Path=/; Domain=shop.example.com'), from('/me'), false, 'https://shop.example.com')).toBe(true);
    expect(page.headers).toEqual({ 'set-cookie': ['session=2; Path=/; Domain=.example.com', 'exact=1; Path=/; Domain=shop.example.com'] });
    const unknown = pageOf();
    expect(addCookies(unknown, answer('session=2; Path=/; Domain=shop.example', 'far=1; Path=/; Domain=example.com'), from('/me'), false, undefined)).toBe(false);
    expect(unknown.headers).toEqual({ 'set-cookie': ['session=2; Path=/; Domain=shop.example'] });
  });
});

describe('cookiesFor()', () => {
  it('gives the cookies of the request of the page as they are when its response sets none', () => {
    expect(cookiesFor(pageOf('a=1;b=2; a=3', { Vary: 'Cookie' }), '/api')).toBe('a=1;b=2; a=3');
    expect(cookiesFor(pageOf(), '/api')).toBe('');
    expect(cookiesFor({ base: '/', signal: undefined }, '/api')).toBe('');
  });

  it('gives the ones its response sets in place of the old ones, where their path sends them', () => {
    const page = pageOf('session=1; theme=a=b', { 'set-cookie': ['session=2; Path=/api', 'folder=1', 'root=1; Path=/', 'slash=1; Path=/api/'] });
    expect(cookiesFor(page, '/api/me')).toBe('theme=a=b; session=2; root=1; slash=1');
    expect(cookiesFor(page, '/api')).toBe('theme=a=b; session=2; root=1');
    expect(cookiesFor(page, '/apis')).toBe('session=1; theme=a=b; root=1');
    expect(cookiesFor(page, '/shop/x')).toBe('session=1; theme=a=b; folder=1; root=1');
    expect(cookiesFor({ ...page, request: undefined }, '/x')).toBe('folder=1; root=1');
  });

  it('leaves out the ones it removes', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 0, 1) });
    const past = 'Expires=Thu, 01 Jan 1970 00:00:00 GMT';
    const page = pageOf('a=1; b=1; c=1; d=1', { 'set-cookie': ['a=; Path=/; Max-Age=0', `b=; Path=/; ${past}`, `c=2; Path=/; Max-Age=60; ${past}`, 'd=2; Path=/; Expires=Fri, 01 Jan 2027 00:00:00 GMT'] });
    expect(cookiesFor(page, '/api')).toBe('c=2; d=2');
  });
});
