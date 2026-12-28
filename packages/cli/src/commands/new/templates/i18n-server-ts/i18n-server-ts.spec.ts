import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { validateHeaderName, validateHeaderValue } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { fillPageTemplate, isRedirectPage, negotiateLocale, type RenderedPage, streamPageTemplate, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { describe, expect, it, vi } from 'vitest';
import { serverTs } from '../server-ts/server-ts';
import { i18nServerTs } from './i18n-server-ts';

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
 * What a worker the server starts answers: the page of a request, or the error rendering it.
 */
type Render = (locale: string, url: string, headers: Record<string, string>) => string | RenderedPage | Error;

/**
 * A worker the server starts, answering in the place of the entry of a language.
 */
class FakeWorker {
  static instances: FakeWorker[] = [];
  /**
   * The pages whose visitor left, and what the server does while it renders one.
   */
  static left: number[] = [];
  static leave: (() => void) | undefined;
  static render: Render = (locale, url) => `<p>${locale} ${url}</p>`;
  readonly handlers: Record<string, (value?: unknown) => void> = {};
  readonly locale: string;

  constructor(readonly code: string, readonly options: { eval: boolean, workerData: { common: string, entry: string, name: string } }) {
    this.locale = /dist\/([^/]+)\/server/.exec(options.workerData.entry)![1];
    FakeWorker.instances.push(this);
  }

  on(event: string, handler: (value?: unknown) => void): this {
    this.handlers[event] = handler;
    return this;
  }

  postMessage({ id, url, headers }: { id: number, url?: string, headers: Record<string, string> }): void {
    if (!url) {
      FakeWorker.left.push(id);
      return;
    }

    queueMicrotask(() => {
      FakeWorker.leave?.();
      const page = FakeWorker.render(this.locale, url, headers);
      this.handlers['message']({ id, ...(page instanceof Error ? { error: page.message } : { page }) });
    });
  }
}

/**
 * Runs the whole generated server, as Node runs it once the project is built, on files given in place of the ones of
 * the project and workers answering in place of the entries, and gives its handler of the requests.
 *
 * @param files - The files of the project, by path from its folder (`dist/i18n.json`): their content, or the error
 * reading them throws. Any other file is missing.
 * @param name - The name of the root component.
 * @returns A promise resolving, once the server starts, to a function answering a request for a URL.
 */
async function startServer(files: Record<string, string | Error>, name = 'my-app-root'): Promise<(url: string, headers?: Record<string, string>, prepare?: (response: FakeResponse) => void) => Promise<FakeResponse>> {
  const { outputText } = transpileModule(i18nServerTs(name), { compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ESNext } });
  // The module as the body of a function: its imports given as parameters, the handler returned rather than listening
  const body = outputText
    .replace(/^import .+\n/gm, '')
    .replaceAll('import.meta.dirname', 'APP_DIR')
    .replaceAll('import.meta.resolve', 'resolveModule')
    .replace('createServer(', 'return (')
    .replace(/\)\.setTimeout\(60_000\)\.listen\(.+\n$/, ');\n');
  const contents = new Map(Object.entries(files).map(([path, content]) => [resolve(APP_DIR, path), content]));
  const readFile = vi.fn(async (path: string, encoding?: 'utf-8'): Promise<string | Buffer> => {
    const content = contents.get(path);
    if (content instanceof Error) {
      throw content;
    }

    if (content === undefined) {
      throw Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: 'ENOENT' });
    }

    return encoding ? content : Buffer.from(content);
  });
  const imports = {
    process: { env: {}, on: PROCESS_ON },
    APP_DIR,
    resolveModule: (specifier: string) => `file:///modules/${specifier}.js`,
    readFile,
    Worker: FakeWorker,
    fillPageTemplate,
    isRedirectPage,
    streamPageTemplate,
    Readable,
    pipeline,
    negotiateLocale,
    toRenderedPage,
    toSameOriginPath,
    extname,
    isAbsolute,
    join,
    normalize,
    relative,
    resolve,
    sep,
    pathToFileURL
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
 * The files of a project built in English and Italian.
 *
 * @param extra - The files it adds, or replaces.
 * @param manifest - The `i18n.json` of the build.
 * @returns The files, by path.
 */
function createFiles(extra: Record<string, string | Error> = {}, manifest: object = { sourceLocale: 'en', locales: ['en', 'it'], base: '/' }): Record<string, string | Error> {
  return {
    'dist/i18n.json': JSON.stringify(manifest),
    'dist/en/client/index.html': '<html lang="en"><body><!--xd-ssr--></body></html>',
    'dist/en/server/index.html': '<html lang="en"><body><!--xd-ssr--></body></html>',
    'dist/it/client/index.html': '<html lang="it"><body><!--xd-ssr--></body></html>',
    'dist/it/client/assets/app.js': 'console.log("ciao")',
    ...extra
  };
}

describe('i18nServerTs()', () => {
  it('tells the worker of a visitor leaving while it renders the page, answering and reporting nothing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { render } = FakeWorker;
    FakeWorker.render = () => new Error('aborted');
    const answer = await startServer(createFiles());
    const response = await answer('/it/', {}, response => {
      FakeWorker.leave = () => response.close!();
    });
    FakeWorker.leave = undefined;
    FakeWorker.render = () => '<p></p>';
    // The end of a page answered is not one its visitor left
    (await answer('/it/')).close!();
    FakeWorker.render = render;

    expect(response.status).toBeUndefined();
    expect(FakeWorker.left).toEqual([1]);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('renders no page for a visitor who left while the files were read', async () => {
    const { render } = FakeWorker;
    FakeWorker.render = vi.fn(render);
    const answer = await startServer(createFiles());
    const response = await answer('/it/', {}, response => {
      response.destroyed = true;
    });

    expect(response.status).toBeUndefined();
    expect(FakeWorker.render).not.toHaveBeenCalled();
    FakeWorker.render = render;
  });

  it('keeps running after a rejection nothing handles, reporting it', async () => {
    PROCESS_ON.mockClear();
    await startServer(createFiles());
    const [event, report] = PROCESS_ON.mock.calls[0];
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    report('refused');

    expect(event).toBe('unhandledRejection');
    expect(error).toHaveBeenCalledWith('refused');
    error.mockRestore();
  });

  it('keeps a rendered page out of the shared caches, and has the browser read every file as its type', async () => {
    const answer = await startServer(createFiles());

    expect((await answer('/it/')).defaults).toEqual({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
    expect((await answer('/it/assets/app.js')).defaults).toEqual({ 'X-Content-Type-Options': 'nosniff' });
  });

  it('leaves the server of a project without i18n as it is', () => {
    expect(serverTs('my-app-root')).not.toContain('negotiateLocale');
    expect(serverTs('my-app-root')).toContain('dist/client');
  });

  it('names the root component the browser renders when a page fails, and imports the negotiation of the languages', () => {
    const content = i18nServerTs('shop-root');

    expect(content).toContain('const FALLBACK = \'<shop-root></shop-root>\';');
    expect(content).toContain('negotiateLocale');
    expect(content).toContain('Vary: \'Accept-Language\'');
    expect(content).toContain('fillPageTemplate(template, \'<!--xd-ssr-->\', page)');
  });

  describe('the server running', () => {
    it.each([
      ['it-IT,it;q=0.9,en;q=0.8', '/it/'],
      ['fr, en;q=0.5', '/en/'],
      ['en;q=0.1, it;q=0.7', '/it/'],
      ['*', '/en/'],
      [undefined, '/en/']
    ])('redirects the root to the language of Accept-Language %s, to %s, varying on it', async (header, location) => {
      FakeWorker.instances = [];
      const request = await startServer(createFiles());

      const response = await request('/', header === undefined ? {} : { 'accept-language': header });

      expect(response.status).toBe(302);
      expect(response.headers).toEqual({ Location: location, Vary: 'Accept-Language' });
      expect(FakeWorker.instances).toHaveLength(0);
    });

    it('keeps the query string of the root', async () => {
      const request = await startServer(createFiles());

      const response = await request('/?utm=a', { 'accept-language': 'it' });

      expect(response.headers?.Location).toBe('/it/?utm=a');
    });

    it('serves each language below the base of the build, whatever the base ends with', async () => {
      const request = await startServer(createFiles({}, { sourceLocale: 'en', locales: ['en', 'it'], base: '/app' }));

      expect((await request('/app/', { 'accept-language': 'it' })).headers?.Location).toBe('/app/it/');
      expect((await request('/app')).status).toBe(404);
      expect((await request('/')).status).toBe(404);
      expect((await request('/app/it')).headers?.Location).toBe('/app/it/');
      expect((await request('/it/')).status).toBe(404);
      expect((await request('/app/it/about')).body).toBe('<html lang="it"><body><p>it /app/it/about</p></body></html>');
    });

    it('answers a 404 to a path that is no language, a language only by its prefix, or no path of the server', async () => {
      const request = await startServer(createFiles());

      for (const url of ['/de/', '/de', '/italian/', '/about', '/assets/app.js', '/itx/']) {
        expect((await request(url)).status, url).toBe(404);
      }
    });

    it('redirects the path of a language without the slash to the one with it, keeping the query string', async () => {
      const request = await startServer(createFiles());

      const response = await request('/it?a=1');

      expect(response.status).toBe(308);
      expect(response.headers).toEqual({ Location: '/it/?a=1' });
    });

    it('renders the pages of a language in its template with the entry built for it, looked for once', async () => {
      FakeWorker.instances = [];
      FakeWorker.render = (locale, url) => ({ html: `<app>${locale} ${url}</app>`, title: undefined });
      const request = await startServer(createFiles());

      const first = await request('/it/about?x=1');
      const second = await request('/it/team');
      const english = await request('/en/');

      expect(first.status).toBe(200);
      expect(first.headers).toEqual({ 'Content-Type': 'text/html; charset=utf-8' });
      expect(first.body).toBe('<html lang="it"><body><app>it /it/about?x=1</app></body></html>');
      expect(second.body).toBe('<html lang="it"><body><app>it /it/team</app></body></html>');
      // The template of the server build for English, the one of the browser build for Italian
      expect(english.body).toBe('<html lang="en"><body><app>en /en/</app></body></html>');
      expect(FakeWorker.instances.map(worker => worker.locale)).toEqual(['it', 'en']);
      expect(FakeWorker.instances[0].options).toEqual({
        eval: true,
        workerData: { common: 'file:///modules/@xaendar/common.js', entry: pathToFileURL(resolve(APP_DIR, 'dist/it/server/entry-server.js')).href, name: 'dist/it/server/entry-server.js' }
      });
    });

    it('sends the parts of a page as they are ready, a page failing meanwhile or left ending there', async () => {
      FakeWorker.render = (_locale, url): RenderedPage => ({ html: '<p></p>', stream: url === '/it/' ? streamOf('<i>1</i>', '<i>2</i>') : streamOf(new Error('left')) });
      const request = await startServer(createFiles());

      const page = await request('/it/');
      await vi.waitFor(() => expect(page.body).toBe('<html lang="it"><body><p></p><i>1</i><i>2</i></body></html>'));
      const left = await request('/it/left');
      await new Promise(resolve => setTimeout(resolve, 5));
      expect([left.status, left.body]).toEqual([200, undefined]);
    });

    it('answers a redirect of a page with its status and location, and any status of a page with its headers', async () => {
      FakeWorker.render = (_locale, url): RenderedPage => url === '/it/old'
        ? { html: '', status: 301, location: '/it/new', headers: { Location: 'ignored', 'X-A': 'b' } }
        : { html: '<gone></gone>', status: 410, headers: { 'content-type': 'text/plain', 'X-A': 'b' } };
      const request = await startServer(createFiles());

      const redirect = await request('/it/old');
      const gone = await request('/it/gone');

      expect(redirect.status).toBe(301);
      expect(redirect.headers).toEqual({ 'X-A': 'b', Location: '/it/new' });
      expect(gone.status).toBe(410);
      expect(gone.headers).toEqual({ 'X-A': 'b', 'Content-Type': 'text/html; charset=utf-8' });
    });

    it('serves the files of the build of a language below its prefix, a 404 for a missing one, a page for any other path', async () => {
      FakeWorker.render = (locale, url) => `<p>${locale} ${url}</p>`;
      const request = await startServer(createFiles());

      const file = await request('/it/assets/app.js');
      const missing = await request('/it/assets/other.js');
      const unknown = await request('/it/assets/other.bin');
      const index = await request('/it/index.html');
      const escaped = await request('/it/..%2F..%2Fen/client/index.html');

      expect(file.status).toBe(200);
      expect(file.headers).toEqual({ 'Content-Type': 'text/javascript' });
      expect(file.body?.toString()).toBe('console.log("ciao")');
      expect(missing.status).toBe(404);
      expect(unknown.status).toBe(200);
      expect(unknown.body).toContain('<p>it /it/assets/other.bin</p>');
      // The template is never served by its name: the page is rendered
      expect(index.body).toContain('<p>it /it/index.html</p>');
      expect(escaped.body).toContain('<p>it /it/..%2F..%2Fen/client/index.html</p>');
    });

    it('serves a file with no known extension as binary, and never the template under another name', async () => {
      const request = await startServer(createFiles({ 'dist/it/client/data.bin': 'xx', 'dist/it/client/copy': '<html lang="it"><body><!--xd-ssr--></body></html>' }));

      expect((await request('/it/data.bin')).headers).toEqual({ 'Content-Type': 'application/octet-stream' });
      expect((await request('/it/copy')).body).toContain('<p>it /it/copy</p>');
    });

    it('answers the pages xd prerender wrote with their status and headers, rendering nothing, and not their files', async () => {
      FakeWorker.instances = [];
      const request = await startServer(createFiles({
        'dist/it/server/prerendered.json': JSON.stringify({
          pages: { '/it/about': { file: 'about/index.html', status: 203, headers: { 'X-Page': 'about' } }, '/it/lost': { file: 'lost/index.html' } },
          hidden: ['404.html']
        }),
        'dist/it/client/about/index.html': '<html>about</html>',
        'dist/it/client/404.html': '<html>404</html>'
      }));

      const about = await request('/it/about');
      const lost = await request('/it/lost');
      const file = await request('/it/ABOUT/index.html');
      const hidden = await request('/it/404.html');

      expect(about.status).toBe(203);
      expect(about.headers).toEqual({ 'X-Page': 'about', 'Content-Type': 'text/html; charset=utf-8' });
      expect(about.body).toBe('<html>about</html>');
      // A page whose file cannot be read is rendered
      expect(lost.body).toBe('<html lang="it"><body><p>it /it/lost</p></body></html>');
      expect(file.body).toContain('<p>it /it/ABOUT/index.html</p>');
      expect(hidden.body).toContain('<p>it /it/404.html</p>');
    });

    it('renders a page whose file prerendered.json names outside of the build of the browser', async () => {
      const request = await startServer(createFiles({
        'dist/it/server/prerendered.json': JSON.stringify({ pages: { '/it/escape': { file: '../../../secret.html' } } }),
        'secret.html': 'secret'
      }));

      expect((await request('/it/escape')).body).toContain('<p>it /it/escape</p>');
    });

    it('answers a 500 and does not keep a language it cannot find, looking again at its next request', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const files = createFiles();
      delete files['dist/it/client/index.html'];
      const request = await startServer(files);

      expect((await request('/it/')).status).toBe(500);
      expect((await request('/it/')).status).toBe(500);
      // The other languages are served
      expect((await request('/en/')).status).toBe(200);
    });

    it('does not start when the manifest of the languages cannot be read, nor a prerendered.json that cannot be parsed or read', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(startServer({})).rejects.toThrow('ENOENT');

      const bad = await startServer(createFiles({ 'dist/it/server/prerendered.json': '{' }));
      expect((await bad('/it/')).status).toBe(500);
      const unreadable = await startServer(createFiles({ 'dist/it/server/prerendered.json': new Error('EACCES') }));
      expect((await unreadable('/it/')).status).toBe(500);
    });

    it('answers the root component without content with a 500 when the entry fails, a worker stops or a header is refused', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      FakeWorker.instances = [];
      FakeWorker.render = (_locale, url) => url === '/it/fail'
        ? new Error('boom')
        : url === '/it/status' ? { html: '', status: 99999 } : { html: '', location: 'a\nb', status: 302 };
      const request = await startServer(createFiles());

      const failed = await request('/it/fail');
      const status = await request('/it/status');
      const header = await request('/it/header');

      expect(failed.status).toBe(500);
      expect(failed.body).toBe('<html lang="it"><body><my-app-root></my-app-root></body></html>');
      expect(status.status).toBe(500);
      expect(header.status).toBe(500);
      expect(header.statusMessage).toBe('');
    });

    it('destroys a response whose headers are sent when its page is refused', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      FakeWorker.render = () => ({ html: '' });
      const request = await startServer(createFiles());

      const response = await request('/it/', {}, response => {
        response.writeHead = () => {
          response.headersSent = true;
          throw new Error('refused');
        };
      });

      expect(response.destroy).toHaveBeenCalledOnce();
    });

    it('starts a new worker for a language whose worker stopped, rejecting the pages waiting', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      FakeWorker.instances = [];
      FakeWorker.render = () => '<p>ok</p>';
      const request = await startServer(createFiles());
      await request('/it/');
      const [worker] = FakeWorker.instances;
      FakeWorker.render = () => {
        worker.handlers['exit']();
        return new Error('late');
      };

      expect((await request('/it/')).status).toBe(500);
      FakeWorker.render = () => '<p>again</p>';
      const again = await request('/it/');

      expect(again.body).toContain('<p>again</p>');
      expect(FakeWorker.instances).toHaveLength(2);
    });

    it('rejects the pages waiting for a worker that fails, and starts another for the next request', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      FakeWorker.instances = [];
      FakeWorker.render = () => {
        FakeWorker.instances[0].handlers['error'](new Error('crash'));
        return '<p>never</p>';
      };
      const request = await startServer(createFiles());

      expect((await request('/it/')).status).toBe(500);
      // The error of a worker already replaced is not the one of its successor, and a value that is no error is text
      FakeWorker.instances[0].handlers['error']('late');
      FakeWorker.render = () => '<p>fine</p>';

      expect((await request('/it/')).body).toContain('<p>fine</p>');
      expect(FakeWorker.instances).toHaveLength(2);
    });
  });

  describe('the worker of a language', () => {
    /**
     * Gives the source the server runs in each worker.
     *
     * @returns The code.
     */
    function readWorkerCode(): string {
      return /const WORKER = `([\s\S]+?)`;/.exec(i18nServerTs('my-app-root'))![1].replaceAll('\\`', '`').replaceAll('\\$', '$');
    }

    /**
     * Runs the code of the worker on an entry and a module of common given, answering one request.
     *
     * @param entrySource - The source of the entry.
     * @param read - Reads the answer while the worker still runs.
     * @param after - Sends the worker more messages after the request.
     * @returns What the worker answers to a request for `/it/`.
     */
    async function run(entrySource: string, read = async (answer: { id: number, page?: unknown, error?: string }) => answer, after?: (worker: Worker) => void): Promise<{ id: number, page?: unknown, error?: string }> {
      const dir = mkdtempSync(join(tmpdir(), 'xaendar-i18n-worker-'));
      try {
        writeFileSync(join(dir, 'common.mjs'), 'export const toPageRequest = (url, headers, _secure, signal) => ({ url, headers, signal, toJSON: () => ({ url, headers }) });');
        writeFileSync(join(dir, 'entry.mjs'), entrySource);
        const worker = new Worker(readWorkerCode(), {
          eval: true,
          workerData: { common: pathToFileURL(join(dir, 'common.mjs')).href, entry: pathToFileURL(join(dir, 'entry.mjs')).href, name: 'dist/it/server/entry-server.js' }
        });
        return await new Promise<{ id: number, page?: unknown, error?: string }>((done, fail) => {
          worker.once('message', message => done(message));
          worker.once('error', fail);
          worker.postMessage({ id: 7, url: '/it/', headers: { a: 'b' } });
          after?.(worker);
        }).then(read).finally(() => void worker.terminate());
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    it('renders the page of a request with the Request the entry reads', async () => {
      const answer = await run('export const render = async (url, request) => ({ html: url + JSON.stringify(request) });');

      expect(answer).toEqual({ id: 7, page: { html: '/it/{"url":"/it/","headers":{"a":"b"}}' } });
    });

    it('gives the server the stream of the parts of a page, which it reads as they are ready', async () => {
      const parts = new Array<string>();
      await run('export const render = async () => ({ html: "", stream: new ReadableStream({ start: controller => { controller.enqueue("1"); setTimeout(() => { controller.enqueue("2"); controller.close(); }, 5); } }) });', async answer => {
        for await (const part of (answer.page as { stream: ReadableStream<string> }).stream) {
          parts.push(part);
        }

        return answer;
      });

      expect(parts).toEqual(['1', '2']);
    });

    it('aborts the page of a visitor leaving, whose other pages go on', async () => {
      const answer = await run('export const render = (url, request) => new Promise((_, reject) => request.signal.addEventListener("abort", () => reject(new Error("left"))));', undefined, worker => {
        worker.postMessage({ id: 8 });
        worker.postMessage({ id: 7 });
      });

      expect(answer).toMatchObject({ id: 7, error: expect.stringContaining('left') });
    });

    it('answers the error of a page that fails, naming it', async () => {
      const answer = await run('export const render = () => { throw new Error("boom"); };');

      expect(answer.error).toContain('boom');
    });

    it('answers the error of a thrown value that is not an error as text', async () => {
      const answer = await run('export const render = () => { throw "plain"; };');

      expect(answer.error).toBe('plain');
    });

    it('answers the file to fix when the entry exports no render', async () => {
      const answer = await run('export const other = 1;');

      expect(answer.error).toContain('dist/it/server/entry-server.js does not export render(url)');
    });
  });
});
