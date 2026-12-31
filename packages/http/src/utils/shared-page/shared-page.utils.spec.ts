import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ServerPage } from '../../types/server-page.type';
import { isShared, keepForVisitor } from './shared-page.utils';

const flags = vi.hoisted(() => ({ dev: true }));
vi.mock('../build-flags/build-flags.utils', () => ({
  get DEV() {
    return flags.dev;
  }
}));

/**
 * A page answering a request, whose response has the headers given.
 */
function pageOf(headers?: ServerPage['headers']): ServerPage {
  return { base: '/', signal: undefined, request: new Request('https://shop.example/article?id=1'), headers };
}

afterEach(() => {
  flags.dev = true;
});

describe('isShared()', () => {
  it('reads the header of every cache, a CDN having its own', () => {
    expect(isShared({ base: '/', signal: undefined })).toBe(true);
    const kept: ServerPage['headers'][] = [undefined, {}, { 'x-robots-tag': 'all' }, { 'Cache-Control': 'private' }, { 'cache-control': 'max-age=0, no-store' }, { 'CDN-Cache-Control': 'no-store', 'surrogate-control': 'no-store', 'X-Accel-Expires': '0' }];
    for (const headers of kept) {
      expect(isShared(pageOf(headers)), JSON.stringify(headers)).toBe(false);
    }

    for (const name of ['Cache-Control', 'CDN-Cache-Control', 'Cloudflare-CDN-Cache-Control', 'vercel-cdn-cache-control', 'Surrogate-Control', 'Edge-Control']) {
      expect(isShared(pageOf({ ...name !== 'Cache-Control' && { 'Cache-Control': 'private, no-cache' }, [name]: 'max-age=600' })), name).toBe(true);
    }

    for (const time of ['600', '@1893456000']) {
      expect(isShared(pageOf({ 'Cache-Control': 'private, no-cache', 'X-Accel-Expires': time })), time).toBe(true);
    }
  });
});

describe('keepForVisitor()', () => {
  it('keeps the page from the caches its headers, written later, let have it, telling it in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const page = pageOf();
    keepForVisitor(page, 'https://shop.example/api/me');
    keepForVisitor(page, 'https://shop.example/api/orders');
    page.headers = { Vary: 'Cookie', 'cache-control': 'private', 'cdn-cache-control': 'max-age=600', 'x-accel-expires': '600', 'set-cookie': ['a=1', 'b=2'] };
    expect(isShared(page)).toBe(false);
    page.beforeSend!();
    expect(page.headers).toEqual({ Vary: 'Cookie', 'cache-control': 'no-store', 'set-cookie': ['a=1', 'b=2'] });
    expect(warn.mock.calls).toEqual([["@xaendar/http: /article is sent with Cache-Control: no-store in place of cdn-cache-control: max-age=600, since a guard or an initializer requested https://shop.example/api/me for its visitor, whose answer a cache would give to others. Give the request credentials: 'omit' if its answer is the same for everyone, or send it from a component"]]);
    flags.dev = false;
    page.headers = { 'Cache-Control': 'public' };
    page.beforeSend!();
    expect(page.headers).toEqual({ 'cache-control': 'no-store' });
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('leaves the headers of a page no cache may share', () => {
    for (const headers of [undefined, { 'Cache-Control': 'private, max-age=60' }]) {
      const page = pageOf(headers);
      keepForVisitor(page, 'https://shop.example/api/me');
      page.beforeSend!();
      expect(page.headers).toBe(headers);
    }
  });
});
