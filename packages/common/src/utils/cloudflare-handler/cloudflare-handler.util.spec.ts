import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { _keepFailedPageCookies } from '../failed-page/failed-page.util';
import type { RenderedPage } from '../rendered-page/rendered-page.util';
import { type CloudflareHandlerOptions, createCloudflareHandler } from './cloudflare-handler.util';

/**
 * The template of the pages, as `xd build` writes it.
 */
const TEMPLATE = '<html><head><title>App</title></head><body><!--xd-ssr--></body></html>';

/**
 * The page of a failure.
 */
const FALLBACK = '<app-root></app-root>';

/**
 * Answers a request with the handler of an application rendering its pages with the function given.
 *
 * @param render - The function its entry exports.
 * @param url - The URL of the request.
 * @param init - What the request adds.
 * @param template - The template of the pages.
 * @returns A promise resolving to the response.
 */
function answer(render: CloudflareHandlerOptions['render'], url = 'https://example.com/', init?: RequestInit, template = TEMPLATE): Promise<Response> {
  return createCloudflareHandler({ render, template, fallback: FALLBACK })(new Request(url, init));
}

/**
 * Creates the parts of a page, telling when they are ended.
 *
 * @param cancel - What is called when nobody reads them any more.
 * @returns The stream.
 */
function createParts(cancel?: () => void): ReadableStream<string> {
  return new ReadableStream({
    pull: controller => {
      controller.enqueue('<i>part</i>');
      cancel || controller.close();
    },
    cancel
  }, { highWaterMark: 0 });
}

describe('createCloudflareHandler()', () => {
  let error: MockInstance<typeof console.error>;

  beforeEach(() => {
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws for a template without the outlet, before any request', () => {
    expect(() => createCloudflareHandler({ render: () => '', template: '<body></body>', fallback: FALLBACK })).toThrow('holds no <!--xd-ssr-->');
  });

  it('renders a page into the template, giving the entry its path, its query string and the request as it is', async () => {
    const render = vi.fn(async (url: string) => `<p>${url}</p>`);
    const request = new Request('https://example.com//users/john.doe?tab=1');
    const response = await createCloudflareHandler({ render, template: TEMPLATE, fallback: FALLBACK })(request);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('<html><head><title>App</title></head><body><p>/users/john.doe?tab=1</p></body></html>');
    expect(Object.fromEntries(response.headers)).toEqual({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff' });
    expect(render).toHaveBeenCalledExactlyOnceWith('/users/john.doe?tab=1', request, expect.anything());
  });

  it('answers a page with its status, its head and its headers, each cookie apart', async () => {
    const response = await answer(() => ({
      html: '<p></p>',
      status: 203,
      title: 'Home',
      headers: { 'cache-control': 'max-age=60', 'content-type': 'text/plain', 'Set-Cookie': ['a=1', 'b=2'] }
    }));

    expect(response.status).toBe(203);
    expect(await response.text()).toContain('<title>Home</title>');
    expect(response.headers.get('Cache-Control')).toBe('max-age=60');
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
  });

  it('answers a redirect with its location and no body', async () => {
    const response = await answer(() => ({ html: '', status: 302, location: '/login', headers: { location: '/other', 'Set-Cookie': 'a=1' } }));

    expect(response.status).toBe(302);
    expect(response.body).toBeNull();
    expect(response.headers.get('Location')).toBe('/login');
    expect(response.headers.getSetCookie()).toEqual(['a=1']);
  });

  it('sends the parts of a page after it, ended when the visitor leaves', async () => {
    expect(await (await answer(() => ({ html: '<p></p>', stream: createParts() }))).text()).toBe('<html><head><title>App</title></head><body><p></p><i>part</i></body></html>');

    const cancel = vi.fn();
    await (await answer(() => ({ html: '<p></p>', stream: createParts(cancel) }))).body!.cancel();
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  });

  it.each([['HEAD', 200], ['GET', 204], ['GET', 205], ['GET', 304]])('writes no body for a %s request answering %i, ending the parts of the page', async (method, status) => {
    expect((await answer(() => ({ html: '<p></p>', status }), undefined, { method })).body).toBeNull();

    const cancel = vi.fn();
    const response = await answer(() => ({ html: '<p></p>', status, stream: createParts(cancel) }), undefined, { method });
    expect(response.status).toBe(status);
    expect(response.body).toBeNull();
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
    expect(error).not.toHaveBeenCalled();
  });

  it('answers the root component with a 500 when a page fails, telling its path without its query string, and sending the cookies it had set', async () => {
    const failure = new Error('crash');
    const response = await answer((_url, request) => {
      _keepFailedPageCookies(request, { 'Set-Cookie': 'session=2', 'X-Other': '1' });
      throw failure;
    }, 'https://example.com/about?token=secret');

    expect(response.status).toBe(500);
    expect(await response.text()).toContain(`<body>${FALLBACK}</body>`);
    expect(response.headers.getSetCookie()).toEqual(['session=2']);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.has('X-Other')).toBe(false);
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('the page %s failed'), '/about', failure);
  });

  it('answers the root component with a 500 when the entry gives no page', async () => {
    expect((await answer(() => undefined as unknown as string)).status).toBe(500);
    expect(error).toHaveBeenCalledOnce();
  });

  it.each<[string, Partial<RenderedPage>]>([
    ['a status out of range', { status: 999 }],
    ['a location holding a line break', { status: 302, location: '/a\nb' }],
    ['a head that cannot be written', { htmlAttributes: { 'a b': '' } }]
  ])('answers the root component with a 500 for %s, with the cookies of the page, ending its parts', async (_name, page) => {
    const cancel = vi.fn();
    const response = await answer(() => ({ html: '<p></p>', stream: createParts(cancel), headers: { 'Set-Cookie': 'a=1', 'X-Other': '1' }, ...page }));

    expect(response.status).toBe(500);
    expect(await response.text()).toContain(FALLBACK);
    expect(response.headers.getSetCookie()).toEqual(['a=1']);
    expect(response.headers.has('X-Other')).toBe(false);
    expect(error).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  });

  it('answers the pages below the folder of the <base href>, redirecting the folder without its slash', async () => {
    const render = vi.fn((url: string) => url);
    const template = TEMPLATE.replace('<head>', '<head><base href="/shop/">');
    const redirect = await answer(render, 'https://example.com/shop?a=1', undefined, template);

    expect(redirect.status).toBe(308);
    expect(redirect.headers.get('Location')).toBe('/shop/?a=1');
    expect((await answer(render, 'https://example.com/shopping', undefined, template)).status).toBe(404);
    expect(render).not.toHaveBeenCalled();
    expect(await (await answer(render, 'https://example.com/shop/about', undefined, template)).text()).toContain('/shop/about');
  });

  it('answers a 404 for a file the build does not hold, and renders a path ending with .html', async () => {
    const render = vi.fn(() => '');

    expect((await answer(render, 'https://example.com/assets/main.js')).status).toBe(404);
    expect((await answer(render, 'https://example.com/logo%2ESVG')).status).toBe(404);
    expect(render).not.toHaveBeenCalled();
    expect((await answer(render, 'https://example.com/old.html')).status).toBe(200);
  });

  it('renders no page for the request of a page, telling it, for no cache to keep', async () => {
    const render = vi.fn(() => '');
    const response = await answer(render, 'https://example.com/api/users', { headers: { 'X-Xaendar-Page': '1' } });

    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(render).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('a page requested /api/users, which no API answers'));
  });

  it('reports nothing for a visitor who left', async () => {
    const left = new AbortController();
    const response = await answer(async () => {
      left.abort();
      throw new Error('aborted');
    }, undefined, { signal: left.signal });

    expect(response.status).toBe(499);
    expect(error).not.toHaveBeenCalled();
  });

  it('has the pages of an application with i18n fail, telling why, rather than answering them all in the source language', async () => {
    // As the entry-server.ts of a project with every language in one build
    const render = (_url: string, _request: Request, options?: { locale?: string }): string => `<p>${{ locale: 'en', ...options }.locale}</p>`;

    expect((await answer(render)).status).toBe(500);
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.anything(), '/', expect.objectContaining({ message: expect.stringContaining('does not choose the language') }));

    expect(await (await answer((url, request) => render(url, request, { locale: 'it' }))).text()).toContain('<p>it</p>');
  });
});
