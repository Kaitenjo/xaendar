import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewLocales, type PreviewLocalesOptions } from './preview-locales.utils';

/**
 * Temporary folder holding the builds.
 */
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-preview-locales-'));
  mkdirSync(join(root, 'it', 'client', 'about'), { recursive: true });
  mkdirSync(join(root, 'en', 'client'), { recursive: true });
  writeFileSync(join(root, 'it', 'client', 'index.html'), 'it');
  writeFileSync(join(root, 'it', 'client', 'about', 'index.html'), 'about');
  writeFileSync(join(root, 'it', 'client', 'app.js'), 'js');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * Sends a request to the middleware.
 *
 * @param url - The URL.
 * @param options - The builds, apart from `root`.
 * @param request - What the request adds: its method and headers.
 * @returns The status and headers written, the URL the request ends with and whether the preview was called.
 */
function send(url: string, options: Partial<PreviewLocalesOptions> = {}, request: Partial<IncomingMessage> = {}): { status?: number, headers?: Record<string, string>, url?: string, next: boolean } {
  const result: { status?: number, headers?: Record<string, string>, url?: string, next: boolean } = { next: false };
  const response = {
    writeHead(status: number, headers?: Record<string, string>) {
      Object.assign(result, { status, headers });
      return response;
    },
    end: vi.fn()
  };
  const incoming = { url, method: 'GET', headers: {}, ...request } as IncomingMessage;
  previewLocales({ root, base: '/', locales: ['en', 'it'], sourceLocale: 'en', clientFolder: 'client', fallback: false, ...options })(incoming, response as unknown as ServerResponse, () => {
    result.next = true;
  });
  result.url = incoming.url;
  return result;
}

describe('previewLocales()', () => {
  it('redirects the root to the language the visitor prefers, the source one by default, keeping the query string', () => {
    expect(send('/', {}, { headers: { 'accept-language': 'it-IT,it;q=0.9' } })).toMatchObject({ status: 302, headers: { Location: '/it/', Vary: 'Accept-Language' }, next: false });
    expect(send('/?a=1')).toMatchObject({ status: 302, headers: { Location: '/en/?a=1', Vary: 'Accept-Language' } });
  });

  it('answers a 404 to a path below no language, or outside of the base', () => {
    for (const url of ['/de/', '/de', '/about', '/italian/', '/it.x']) {
      expect(send(url), url).toMatchObject({ status: 404, next: false });
    }

    expect(send('/it/', { base: '/app/' })).toMatchObject({ status: 404 });
    expect(send('/app/de/', { base: '/app/' })).toMatchObject({ status: 404 });
  });

  it('redirects a language without its slash to the one with it', () => {
    expect(send('/it?x=1')).toMatchObject({ status: 308, headers: { Location: '/it/?x=1' }, next: false });
  });

  it('leads a path of a language to its build of the browser, below the base', () => {
    expect(send('/it/about/?x=1')).toMatchObject({ next: true, url: '/it/client/about/?x=1' });
    expect(send('/app/it/app.js', { base: '/app/' })).toMatchObject({ next: true, url: '/app/it/client/app.js' });
    expect(send('/app/', { base: '/app/' }, { headers: { 'accept-language': 'it' } })).toMatchObject({ status: 302, headers: { Location: '/app/it/', Vary: 'Accept-Language' } });
  });

  it('answers a 404 to a path decoded out of the build of its language, the one of the server beside it included', () => {
    mkdirSync(join(root, 'it', 'server'));
    writeFileSync(join(root, 'it', 'server', 'entry-server.js'), 'server');
    // Each separator of the system: a URL keeps the encoded ones
    for (const separator of ['%2F', encodeURIComponent(sep)]) {
      for (const path of [`..${separator}server${separator}entry-server.js`, `x${separator}..${separator}..${separator}server${separator}entry-server.js`, `..${separator}..${separator}en${separator}client${separator}`]) {
        expect(send(`/it/${path}`), path).toMatchObject({ status: 404, next: false });
        expect(send(`/it/${path}`, { fallback: true }), path).toMatchObject({ status: 404, next: false });
      }
    }
  });

  it('leads a path to the build of the language itself in a project without a folder for its browser', () => {
    expect(send('/it/app.js', { clientFolder: '' })).toMatchObject({ next: true, url: '/it/app.js' });
  });

  it('leaves the files the languages share to the preview, which are none of a build for each language', () => {
    mkdirSync(join(root, 'assets'));
    writeFileSync(join(root, 'assets', 'app one.js'), 'js');
    const shared = { clientFolder: '', shared: true };

    expect(send('/assets/app%20one.js?v=1', shared)).toMatchObject({ next: true, url: '/assets/app%20one.js?v=1' });
    expect(send('/app/assets/app%20one.js', { ...shared, base: '/app/' })).toMatchObject({ next: true });
    for (const url of ['/assets', '/assets/missing.js', '/assets/%E0%A4%A', '/..%2Fetc', '/about']) {
      expect(send(url, shared), url).toMatchObject({ status: 404, next: false });
    }

    expect(send('/assets/app%20one.js')).toMatchObject({ status: 404 });
  });

  describe('of a project of a single page', () => {
    const options = { fallback: true };

    it('answers the paths without file with the index.html of the language', () => {
      expect(send('/it/missing', options)).toMatchObject({ next: true, url: '/it/client/index.html' });
      expect(send('/it/missing.html?x=1', options)).toMatchObject({ url: '/it/client/index.html?x=1' });
      expect(send('/it/%E0%A4%A', options)).toMatchObject({ url: '/it/client/index.html' });
      expect(send('/it/missing', { ...options }, { method: 'HEAD' })).toMatchObject({ url: '/it/client/index.html' });
    });

    it('leaves a file, a folder with its page, a path with another extension and any other method to the preview', () => {
      expect(send('/it/app.js', options)).toMatchObject({ url: '/it/client/app.js' });
      expect(send('/it/about', options)).toMatchObject({ url: '/it/client/about' });
      expect(send('/it/', options)).toMatchObject({ url: '/it/client/' });
      expect(send('/it/missing.png', options)).toMatchObject({ url: '/it/client/missing.png' });
      expect(send('/it/missing', options, { method: 'POST' })).toMatchObject({ url: '/it/client/missing' });
    });
  });

  it('uses the root of the request when it has none', () => {
    expect(send(undefined as unknown as string)).toMatchObject({ status: 302, headers: { Location: '/en/' } });
  });
});
