import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { previewPages } from './preview-pages.utils';

let root: string;

/**
 * Asks the middleware for a path, telling what it did: the URL it left to the preview, or what it answered.
 */
function ask(url: string | undefined, method = 'GET', base = '/'): { readonly left?: string, readonly status?: number, readonly body?: string } {
  const request = { url, method } as IncomingMessage;
  const writeHead = vi.fn();
  const end = vi.fn();
  const next = vi.fn();
  previewPages(root, base)(request, { writeHead, end } as unknown as ServerResponse, next);
  if (next.mock.calls.length) {
    return { left: request.url };
  }

  expect(writeHead).toHaveBeenCalledWith(404, { 'Content-Type': 'text/html; charset=utf-8' });
  return { status: 404, body: end.mock.calls[0][0]?.toString() };
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'xd-preview-'));
  for (const [file, content] of Object.entries({
    'index.html': 'home',
    'plain.html': 'plain',
    'about/index.html': 'about',
    'a b/index.html': 'spaced',
    'assets/app.js': 'code',
    '404.html': 'missing',
    'it/404.html': 'mancante',
    'it/chi/index.html': 'chi'
  })) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), content);
  }
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('previewPages()', () => {
  it('leaves the files and the pages asked with their slash to the preview', () => {
    expect(ask('/')).toEqual({ left: '/' });
    expect(ask(undefined)).toEqual({ left: undefined });
    expect(ask('/assets/app.js?v=1')).toEqual({ left: '/assets/app.js?v=1' });
    expect(ask('/plain')).toEqual({ left: '/plain' });
    expect(ask('/about/')).toEqual({ left: '/about/' });
  });

  it('gives the page of a route at its own URL, its query kept', () => {
    expect(ask('/about')).toEqual({ left: '/about/' });
    expect(ask('/about?x=1')).toEqual({ left: '/about/?x=1' });
    expect(ask('/a%20b')).toEqual({ left: '/a%20b/' });
    expect(ask('/it/chi', 'HEAD')).toEqual({ left: '/it/chi/' });
  });

  it('answers the closest 404.html for a path without page, without its content for a HEAD', () => {
    expect(ask('/nowhere')).toEqual({ status: 404, body: 'missing' });
    expect(ask('/about/deeper/still')).toEqual({ status: 404, body: 'missing' });
    expect(ask('/it/niente')).toEqual({ status: 404, body: 'mancante' });
    expect(ask('/it/')).toEqual({ status: 404, body: 'mancante' });
    expect(ask('/nowhere', 'HEAD')).toEqual({ status: 404, body: undefined });
  });

  it('reads the paths below the base the build is served from, leaving any other one to the preview', () => {
    expect(ask('/shop/about', 'GET', '/shop/')).toEqual({ left: '/shop/about/' });
    expect(ask('/shop/assets/app.js', 'GET', '/shop/')).toEqual({ left: '/shop/assets/app.js' });
    expect(ask('/shop/it/niente', 'GET', '/shop/')).toEqual({ status: 404, body: 'mancante' });
    expect(ask('/about', 'GET', '/shop/')).toEqual({ left: '/about' });
  });

  it('leaves what is no page asked: another method, a path it cannot read or out of the build', () => {
    expect(ask('/nowhere', 'POST')).toEqual({ left: '/nowhere' });
    expect(ask('/%E0%A4%A')).toEqual({ left: '/%E0%A4%A' });
    expect(ask('/%2e%2e%2f%2e%2e%2fetc')).toEqual({ left: '/%2e%2e%2f%2e%2e%2fetc' });
  });

  it('leaves a path without page to the preview where the build has no 404.html', () => {
    const empty = mkdtempSync(join(tmpdir(), 'xd-preview-empty-'));
    const next = vi.fn();
    previewPages(empty, '/')({ url: '/nowhere', method: 'GET' } as IncomingMessage, {} as ServerResponse, next);
    expect(next).toHaveBeenCalledTimes(1);
    rmSync(empty, { recursive: true, force: true });
  });
});
