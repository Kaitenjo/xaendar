import { validateHeaderName, validateHeaderValue } from 'node:http';
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { fillPageTemplate, getTextDirection, isRedirectPage, matchLocale, negotiateLocale, type RenderedPage, streamPageTemplate, toPageRequest, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runtimeServerTs } from './runtime-server-ts';

/**
 * The folder of the project, holding `server.ts`.
 */
const APP_DIR = resolve('/app');

/**
 * The response the generated server writes, checking its status and its headers as Node does.
 */
type FakeResponse = {
  status?: number;
  headers?: Record<string, string | string[]>;
  body?: string | Buffer;
  headersSent: boolean;
  statusMessage: string;
  /**
   * The headers set before `writeHead`, which its own replace.
   */
  defaults: Record<string, string>;
  /**
   * Closes the response, as its visitor leaving does.
   */
  close?: () => void;
  /**
   * Whether its visitor left.
   */
  destroyed?: boolean;
  setHeader(name: string, value: string): void;
  getHeaderNames(): string[];
  removeHeader(name: string): void;
  once(event: 'close', listener: () => void): void;
  writeHead(status: number, headers?: Record<string, string | string[]>): FakeResponse;
  end(body?: string | Buffer): void;
  destroy(): void;
};

/**
 * The `render` of the entry of the server.
 */
type Render = (url: string, request: Request, options: { locale: string, base?: string }) => Promise<string | RenderedPage>;

/**
 * Answers a request for a URL.
 */
type Send = (url: string, headers?: Record<string, string>, prepare?: (response: FakeResponse) => void) => Promise<FakeResponse>;

/**
 * Records what the servers listen to on their process.
 */
const PROCESS_ON = vi.fn();

/**
 * Creates a response refusing a status out of range or a header holding a line break, as Node does.
 *
 * @returns The response.
 */
function createResponse(): FakeResponse {
  const response: FakeResponse = {
    headersSent: false,
    statusMessage: '',
    defaults: {},
    setHeader(name, value) {
      response.defaults[name] = value;
    },
    getHeaderNames: () => Object.keys(response.defaults),
    removeHeader(name) {
      delete response.defaults[name];
    },
    once(_event, listener) {
      response.close = listener;
    },
    writeHead(status, headers = {}) {
      if (status < 100 || status > 999) {
        throw new RangeError(`Invalid status code: ${status}`);
      }

      for (const [name, value] of Object.entries(headers)) {
        validateHeaderName(name);
        for (const one of [value].flat()) {
          validateHeaderValue(name, one);
        }
      }

      Object.assign(response, { status, headers, headersSent: true });
      return response;
    },
    end(body) {
      response.body = body;
    },
    destroy: vi.fn()
  };
  return response;
}

/**
 * Pipes a stream into the response, as `pipeline` of Node does.
 *
 * @param source - The stream.
 * @param response - The response.
 * @returns A promise resolving once the stream is read to its end.
 */
async function pipeline(source: Readable, response: FakeResponse): Promise<void> {
  const chunks = new Array<string>();
  for await (const chunk of source) {
    chunks.push(new TextDecoder().decode(chunk));
  }

  response.end(chunks.join(''));
}

/**
 * Creates the stream of the parts following a page.
 *
 * @param parts - The parts: an error makes the stream fail.
 * @returns The stream.
 */
function streamOf(...parts: (string | Error)[]): ReadableStream<string> {
  return new ReadableStream({
    pull: controller => {
      const part = parts.shift();
      part === undefined ? controller.close() : part instanceof Error ? controller.error(part) : controller.enqueue(part);
    }
  });
}

/**
 * Renders a page telling what it is given.
 */
const render = vi.fn<Render>();

/**
 * Runs the whole generated server, as Node runs it once the project is built, on files given in place of the ones of the
 * project and with {@link render} in place of its entry, and gives its handler of the requests.
 *
 * @param files - The files of the project, by path from its folder (`dist/i18n.json`): their content, or the error reading
 * them throws. Any other file is missing.
 * @param entry - What the entry of the server exports.
 * @returns A promise resolving, once the server starts, to a function answering a request for a URL.
 */
async function startServer(files: Record<string, string | Error>, entry: object = { render }): Promise<Send> {
  const { outputText } = transpileModule(runtimeServerTs('my-app-root'), { compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ESNext } });
  // The module as the body of a function: its imports given as parameters, the handler returned rather than listening
  const body = outputText
    .replace(/^import .+\n/gm, '')
    .replaceAll('import.meta.dirname', 'APP_DIR')
    .replaceAll('import.meta.url', '\'file:///app/server.ts\'')
    .replace('import(SERVER_ENTRY)', 'importEntry(SERVER_ENTRY)')
    .replace('createServer(', 'return (')
    .replace(/\)\.setTimeout\(60_000\)\.listen\(.+\n$/, ');\n');
  const contents = new Map(Object.entries(files).map(([path, content]) => [resolve(APP_DIR, path), content]));
  const readFile = async (path: string, encoding?: 'utf-8'): Promise<string | Buffer> => {
    const content = contents.get(path);
    if (content instanceof Error) {
      throw content;
    }

    if (content === undefined) {
      throw Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: 'ENOENT' });
    }

    return encoding ? content : Buffer.from(content);
  };
  const importEntry = async (url: string): Promise<object> => {
    expect(url).toBe('file:///app/dist/server/entry-server.js');
    return entry;
  };
  const imports = {
    process: { env: {}, on: PROCESS_ON },
    APP_DIR, readFile, importEntry,
    fillPageTemplate, getTextDirection, isRedirectPage, matchLocale, negotiateLocale, streamPageTemplate, toPageRequest, toRenderedPage, toSameOriginPath,
    Readable, pipeline,
    extname, isAbsolute, join, normalize, relative, resolve, sep
  };
  const AsyncFunction = (async () => undefined).constructor as new (...parameters: string[]) => (...values: unknown[]) => Promise<unknown>;
  const handler = await new AsyncFunction(...Object.keys(imports), body)(...Object.values(imports)) as (request: unknown, response: FakeResponse) => Promise<void>;
  return async (url, headers = {}, prepare) => {
    const response = createResponse();
    prepare?.(response);
    await handler({ url, headers: { host: 'localhost', ...headers } }, response);
    return response;
  };
}

/**
 * The template of the pages.
 */
const TEMPLATE = '<html lang="en"><head></head><body><!--xd-ssr--></body></html>';

/**
 * The files of a project built in English, Italian and Arabic, each below its prefix.
 *
 * @param extra - The files it adds, or replaces.
 * @param base - The base of the project.
 * @returns The files, by path.
 */
function createPrefixed(extra: Record<string, string | Error> = {}, base = '/'): Record<string, string | Error> {
  return {
    'dist/i18n.json': JSON.stringify({ sourceLocale: 'en', locales: ['en', 'it', 'ar'], base, mode: 'runtime', url: 'prefix' }),
    'dist/server/en/index.html': TEMPLATE,
    'dist/server/it/index.html': TEMPLATE.replace('lang="en"', 'lang="it" dir="ltr"'),
    'dist/server/ar/index.html': TEMPLATE.replace('lang="en"', 'lang="ar" dir="rtl"'),
    'dist/client/assets/app.js': 'console.log("ciao")',
    ...extra
  };
}

/**
 * The files of a project whose languages share their URLs.
 *
 * @param extra - The files it adds, or replaces.
 * @returns The files, by path.
 */
function createShared(extra: Record<string, string | Error> = {}): Record<string, string | Error> {
  return {
    'dist/i18n.json': JSON.stringify({ sourceLocale: 'en', locales: ['en', 'it', 'pt-BR'], base: '/', mode: 'runtime', url: 'none' }),
    'dist/server/index.html': TEMPLATE,
    'dist/client/assets/app.js': 'console.log("ciao")',
    ...extra
  };
}

beforeEach(() => {
  render.mockReset();
  render.mockImplementation(async (url, _request, { locale, base }) => ({ html: `<p>${url} ${locale} ${base}</p>`, lang: locale, dir: locale === 'ar' ? 'rtl' : 'ltr' }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('runtimeServerTs()', () => {
  it('aborts the page of a visitor leaving, answering and reporting nothing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let leave: () => void;
    render.mockImplementation(async (_url, request) => {
      leave();
      throw request.signal.reason;
    });
    const answer = await startServer(createPrefixed());
    const response = await answer('/it/', {}, response => {
      leave = () => response.close!();
    });

    expect(response.status).toBeUndefined();
    expect(error).not.toHaveBeenCalled();
  });

  it('renders no page for a visitor who left while the files were read', async () => {
    render.mockClear();
    const answer = await startServer(createPrefixed());
    const response = await answer('/it/', {}, response => {
      response.destroyed = true;
    });

    expect(response.status).toBeUndefined();
    expect(render).not.toHaveBeenCalled();
  });

  it('keeps running after a rejection nothing handles, reporting it', async () => {
    PROCESS_ON.mockClear();
    await startServer(createPrefixed());
    const [event, report] = PROCESS_ON.mock.calls[0];
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    report('refused');

    expect(event).toBe('unhandledRejection');
    expect(error).toHaveBeenCalledWith('refused');
    error.mockRestore();
  });

  it('keeps a rendered page out of the shared caches, and has the browser read every file as its type', async () => {
    const answer = await startServer(createPrefixed());

    expect((await answer('/it/')).defaults).toEqual({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
    expect((await answer('/assets/app.js')).defaults).toEqual({ 'X-Content-Type-Options': 'nosniff' });
  });

  it('does not start without the languages, their templates or a render, nor with a prerendered.json it cannot read', async () => {
    await expect(startServer({})).rejects.toThrow('i18n.json');
    await expect(startServer({ 'dist/i18n.json': createPrefixed()['dist/i18n.json'] })).rejects.toThrow('index.html');
    await expect(startServer(createPrefixed(), {})).rejects.toThrow('does not export render(url, request, options)');
    await expect(startServer(createPrefixed({ 'dist/server/prerendered.json': new Error('EACCES') }))).rejects.toThrow('EACCES');
    await expect(startServer(createPrefixed({ 'dist/server/prerendered.json': '{' }))).rejects.toThrow(SyntaxError);
  });

  describe('of languages below their prefix', () => {
    it.each([
      ['it-IT,it;q=0.9,en;q=0.8', '/it/?a=1'],
      ['fr, en;q=0.5', '/en/?a=1'],
      [undefined, '/en/?a=1']
    ])('redirects the root to the language of Accept-Language %s, to %s, varying on it', async (header, location) => {
      const send = await startServer(createPrefixed());

      expect(await send('/?a=1', header === undefined ? {} : { 'accept-language': header })).toMatchObject({ status: 302, headers: { Location: location, Vary: 'Accept-Language' } });
      expect(render).not.toHaveBeenCalled();
    });

    it('renders each page in the language its path is below, two at once, in the template of the language', async () => {
      const send = await startServer(createPrefixed());

      const [italian, arabic] = await Promise.all([send('/it/about?x=1', { cookie: 'sid=1' }), send('/ar/')]);

      expect(italian).toMatchObject({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      expect(italian.body).toBe('<html lang="it" dir="ltr"><head></head><body><p>/it/about?x=1 it /it/</p></body></html>');
      expect(arabic.body).toBe('<html lang="ar" dir="rtl"><head></head><body><p>/ar/ ar /ar/</p></body></html>');
      const request = render.mock.calls[0][1];
      expect(new URL(request.url).pathname).toBe('/it/about');
      expect(request.headers.get('cookie')).toBe('sid=1');
    });

    it('sends the parts of a page as they are ready, a page failing meanwhile or left ending there', async () => {
      const send = await startServer(createPrefixed());
      render.mockResolvedValueOnce({ html: '<p></p>', stream: streamOf('<i>1</i>', '<i>2</i>') }).mockResolvedValueOnce({ html: '<p></p>', stream: streamOf(new Error('left')) });

      const page = await send('/it/');
      await vi.waitFor(() => expect(page.body).toBe('<html lang="it" dir="ltr"><head></head><body><p></p><i>1</i><i>2</i></body></html>'));
      const left = await send('/it/left');
      await new Promise(resolve => setTimeout(resolve, 5));
      expect([left.status, left.body]).toEqual([200, undefined]);
    });

    it('answers a 404 to a path below no language, and a redirect to one without its slash', async () => {
      const send = await startServer(createPrefixed());

      for (const url of ['/fr/', '/about', '/italian/', '/itx']) {
        expect((await send(url)).status, url).toBe(404);
      }

      expect(await send('/it?a=1')).toMatchObject({ status: 308, headers: { Location: '/it/?a=1' } });
    });

    it('serves the languages below the base of the build, whatever it ends with', async () => {
      const send = await startServer(createPrefixed({}, '/app'));

      expect((await send('/app/', { 'accept-language': 'it' })).headers?.Location).toBe('/app/it/');
      expect((await send('/app/it/')).body).toContain('<p>/app/it/ it /app/it/</p>');
      expect((await send('/app/assets/app.js')).status).toBe(200);
      expect((await send('/assets/app.js')).status).toBe(404);
      expect((await send('/it/')).status).toBe(404);
    });

    it('serves the files the languages share, a 404 for a missing one, and never the templates nor a file out of the build', async () => {
      const send = await startServer(createPrefixed({ 'dist/client/it/index.html': 'page', 'dist/client/copy.html': TEMPLATE, 'dist/client/data.bin': 'xx', 'dist/secret.txt': 'secret' }));

      expect(await send('/assets/app.js')).toMatchObject({ status: 200, headers: { 'Content-Type': 'text/javascript' }, body: Buffer.from('console.log("ciao")') });
      expect((await send('/data.bin')).headers).toEqual({ 'Content-Type': 'application/octet-stream' });
      for (const url of ['/assets/other.js', '/it/other.js', '/copy.html', '/IT/index.html', '/..%2Fsecret.txt', '/%E0%A4%A']) {
        expect((await send(url)).status, url).toBe(404);
      }

      // The page of the path is rendered
      expect((await send('/it/index.html')).body).toContain('<p>/it/index.html it /it/</p>');
    });

    it('answers the pages xd prerender wrote with their status and headers, rendering the ones whose file it cannot read', async () => {
      const send = await startServer(createPrefixed({
        'dist/server/prerendered.json': JSON.stringify({
          pages: { '/it/about': { file: 'it/about/index.html', status: 203, headers: { 'X-Page': 'about' } }, '/it/lost': { file: 'it/lost/index.html' }, '/it/escape': { file: '../secret.html' } },
          hidden: ['404.html']
        }),
        'dist/client/it/about/index.html': '<html>about</html>',
        'dist/client/404.html': '<html>404</html>',
        'dist/secret.html': 'secret'
      }));

      expect(await send('/it/about')).toMatchObject({ status: 203, headers: { 'X-Page': 'about', 'Content-Type': 'text/html; charset=utf-8' }, body: '<html>about</html>' });
      expect(render).not.toHaveBeenCalled();
      expect((await send('/it/lost')).body).toContain('<p>/it/lost it /it/</p>');
      expect((await send('/it/escape')).body).toContain('<p>/it/escape it /it/</p>');
      expect((await send('/404.html')).status).toBe(404);
    });

    it('answers a redirect, a status and the headers of a page', async () => {
      render.mockImplementation(async (url): Promise<RenderedPage> => url === '/it/old'
        ? { html: '', status: 301, location: '/it/new', headers: { Location: 'ignored', 'X-A': 'b' } }
        : { html: '<gone></gone>', status: 410, headers: { 'content-type': 'text/plain', 'X-A': 'b' } });
      const send = await startServer(createPrefixed());

      expect(await send('/it/old')).toMatchObject({ status: 301, headers: { 'X-A': 'b', Location: '/it/new' } });
      expect((await send('/it/gone')).headers).toEqual({ 'X-A': 'b', 'Content-Type': 'text/html; charset=utf-8' });
    });

    it('answers the root component without content, in the language asked for, when its page fails or is refused', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      render.mockImplementation(async url => {
        if (url === '/ar/fail') {
          throw new Error('boom');
        }

        return url === '/ar/status' ? { html: '', status: 99999 } : { html: '', location: 'a\nb', status: 302 };
      });
      const send = await startServer(createPrefixed());

      for (const url of ['/ar/fail', '/ar/status', '/ar/header']) {
        expect(await send(url), url).toMatchObject({ status: 500, statusMessage: '', body: '<html lang="ar" dir="rtl"><head></head><body><my-app-root></my-app-root></body></html>' });
      }
    });

    it('destroys a response whose headers are sent when its page is refused', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const send = await startServer(createPrefixed());

      const response = await send('/it/', {}, response => {
        response.writeHead = () => {
          response.headersSent = true;
          throw new Error('refused');
        };
      });

      expect(response.destroy).toHaveBeenCalledOnce();
    });
  });

  describe('of languages sharing their URLs', () => {
    it.each([
      [{ cookie: 'sid=1; locale=it', 'accept-language': 'pt' }, 'it'],
      [{ cookie: 'locale=PT-br' }, 'pt-BR'],
      [{ cookie: 'locale=de', 'accept-language': 'it' }, 'it'],
      [{ cookie: 'mylocale=it' }, 'en'],
      [{ 'accept-language': 'pt-BR,en;q=0.5' }, 'pt-BR'],
      [{}, 'en']
    ])('renders the root for %o in %s, with no redirect, varying on both headers', async (headers, locale) => {
      const send = await startServer(createShared());

      const response = await send('/', headers as Record<string, string>);

      expect(response).toMatchObject({ status: 200, headers: { Vary: 'Cookie, Accept-Language' } });
      expect(response.body).toBe(`<html dir="ltr" lang="${locale}"><head></head><body><p>/ ${locale} undefined</p></body></html>`);
      expect(render.mock.calls[0][2]).toEqual({ locale });
    });

    it('answers the prerendered pages in the source language alone, and renders the others', async () => {
      const send = await startServer(createShared({
        'dist/server/prerendered.json': JSON.stringify({ pages: { '/': { file: 'index.html' } }, hidden: [] }),
        'dist/client/index.html': '<html>prerendered</html>'
      }));

      expect(await send('/')).toMatchObject({ body: '<html>prerendered</html>', headers: { Vary: 'Cookie, Accept-Language' } });
      expect((await send('/', { cookie: 'locale=it' })).body).toContain('<p>/ it undefined</p>');
    });

    it('serves the files of the build, and varies a redirect too', async () => {
      render.mockResolvedValue({ html: '', status: 302, location: '/new' });
      const send = await startServer(createShared());

      expect((await send('/assets/app.js')).headers).toEqual({ 'Content-Type': 'text/javascript' });
      expect((await send('/assets/other.js')).status).toBe(404);
      expect(await send('/old')).toMatchObject({ status: 302, headers: { Vary: 'Cookie, Accept-Language', Location: '/new' } });
    });
  });
});
