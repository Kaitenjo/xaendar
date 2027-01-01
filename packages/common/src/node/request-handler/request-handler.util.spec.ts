import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, type IncomingHttpHeaders, type IncomingMessage, request as sendRequest, type Server, type ServerOptions, type ServerResponse } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { format } from 'node:util';
import type { WorkerOptions } from 'node:worker_threads';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _keepFailedPageCookies } from '../../utils/failed-page/failed-page.util';
import type { RenderedPage } from '../../utils/rendered-page/rendered-page.util';
import type { RenderLocale } from '../types/destination.type';
import type { RequestHandler } from '../types/request-handler.type';
import { createRequestHandler } from './request-handler.util';

/**
 * The workers started by the servers, and the module they load in place of the build of common.
 */
const workers = vi.hoisted(() => ({ common: '', started: new Array<{ name: string, emit(event: string, error?: Error): boolean, terminate(): Promise<number> }>() }));

vi.mock('node:worker_threads', async importOriginal => {
  const { Worker, ...threads } = await importOriginal<typeof import('node:worker_threads')>();
  return {
    ...threads,
    Worker: class extends Worker {
      readonly name: string;

      constructor(code: string, options: WorkerOptions) {
        super(code, options);
        this.name = options.workerData.name;
        workers.started.push(this);
      }
    }
  };
});

/**
 * What opening a file of a build fails with, as the system does with no file descriptor left: `undefined` opens it.
 */
const opening = vi.hoisted(() => ({ error: undefined as Error | undefined }));

vi.mock('node:fs/promises', async importOriginal => {
  const promises = await importOriginal<typeof import('node:fs/promises')>();
  return { ...promises, open: (...values: Parameters<typeof promises.open>) => opening.error ? Promise.reject(opening.error) : promises.open(...values) };
});

vi.mock('../worker-renderer/common-url/common-url.util', () => ({ getCommonUrl: () => workers.common }));

/**
 * The folders written by the specs, removed at the end.
 */
const folders = new Array<string>();

/**
 * The servers of a spec, closed after it.
 */
const servers = new Array<Server>();

/**
 * Renders the pages of the entries running in this process.
 */
const render = vi.fn<(url: string, request: Request, locale?: RenderLocale) => Promise<string | RenderedPage>>();

/**
 * The entry of a build in this process, whose pages {@link render} renders.
 */
const ENTRY = 'export const render = (...values) => globalThis.renderInSpec(...values);';

/**
 * The template of the pages, the `index.html` of a build.
 */
const TEMPLATE = '<html><body><!--xd-ssr--></body></html>';

/**
 * The files of a project in one language.
 */
const SINGLE_BUILD: Readonly<Record<string, string>> = {
  'server/entry-server.js': ENTRY,
  'server/index.html': TEMPLATE,
  'client/index.html': TEMPLATE,
  'client/app.js': 'app'
};

/**
 * What a server answers.
 */
type Answer = { status: number, statusMessage: string, headers: IncomingHttpHeaders, body: string };

/**
 * Asks a server for a path, sent as it is written.
 */
type Ask = (path: string, headers?: Record<string, string>, method?: string) => Promise<Answer>;

/**
 * Writes files into a folder of the system.
 *
 * @param files - Their content by path, from the folder: a path ending with `/` is a folder.
 * @returns A promise resolving to the folder.
 */
async function writeFiles(files: Readonly<Record<string, string>>): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'xaendar-server-'));
  folders.push(folder);
  for (const [name, content] of Object.entries(files)) {
    const path = join(folder, name);
    await mkdir(name.endsWith('/') ? path : dirname(path), { recursive: true });
    if (!name.endsWith('/')) {
      await writeFile(path, content);
    }
  }

  return folder;
}

/**
 * Listens on a free port with a handler.
 *
 * @param handler - The handler.
 * @param options - The options of the server.
 * @returns A promise resolving to the port.
 */
async function listen(handler: RequestHandler, options: ServerOptions = {}): Promise<number> {
  const server = createServer(options, handler);
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, resolve));
  return (server.address() as AddressInfo).port;
}

/**
 * Starts a server on what `xd build` wrote.
 *
 * @param files - The files of `dist`, by path.
 * @returns A promise resolving to the function asking it for a path.
 */
async function start(files: Readonly<Record<string, string>>): Promise<Ask> {
  const port = await listen(await createRequestHandler({ dist: await writeFiles(files), fallback: '<app-root></app-root>' }));
  return (path, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    sendRequest({ port, path, headers, method, agent: false }, response => {
      const chunks = new Array<Buffer>();
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode!, statusMessage: response.statusMessage!, headers: response.headers, body: Buffer.concat(chunks).toString('utf-8') }));
    }).on('error', reject).end();
  });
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

beforeEach(() => {
  render.mockReset();
  render.mockImplementation(async (url, _request, locale) => locale ? { html: `<p>${url} ${locale.locale} ${locale.base}</p>`, lang: locale.locale } : `<p>${url}</p>`);
  Object.assign(globalThis, { renderInSpec: render });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  opening.error = undefined;
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }

  for (const worker of workers.started.splice(0)) {
    await worker.terminate();
  }
});

afterAll(async () => {
  for (const folder of folders) {
    await rm(folder, { recursive: true, force: true });
  }
});

describe('createRequestHandler()', () => {
  describe('of a project in one language', () => {
    it('renders a page into the template with the entry, its path and query string on the origin of any base, for the request', async () => {
      const ask = await start(SINGLE_BUILD);

      const page = await ask('/users/john.doe?a=1', { cookie: 'sid=1' });
      expect(page).toMatchObject({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<html><body><p>/users/john.doe?a=1</p></body></html>' });
      const [url, request, locale] = render.mock.calls[0];
      expect([url, new URL(request.url).pathname, request.headers.get('cookie'), locale]).toEqual(['/users/john.doe?a=1', '/users/john.doe', 'sid=1', undefined]);
      await ask('//evil.test/x');
      expect(render.mock.calls[1][0]).toBe('/evil.test/x');
    });

    it('keeps a rendered page out of the shared caches, unless its route tells otherwise, and has the browser read every file as its type', async () => {
      const ask = await start(SINGLE_BUILD);

      expect((await ask('/a')).headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-cache' });
      expect((await ask('/app.js')).headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'content-type': 'text/javascript' });
      render.mockResolvedValue({ html: '', headers: { 'Cache-Control': 'max-age=60' } });
      expect((await ask('/a')).headers['cache-control']).toBe('max-age=60');
    });

    it('answers a page with its status, its head and its headers, a redirect with its location and no body, each header the server writes once', async () => {
      const pages: Record<string, RenderedPage> = {
        '/missing': { html: '<b>$& $\' $` $$</b>', status: 404, title: 'Not found', headers: { 'content-type': 'text/plain', 'set-cookie': ['a=1', 'b=2'], 'location': '/x' } },
        '/old': { html: '', status: 308, location: '/new', headers: { location: '/other', Vary: 'Cookie' } }
      };
      render.mockImplementation(async url => pages[url]);
      const ask = await start({ ...SINGLE_BUILD, 'server/index.html': '<head><title>App</title></head><!--xd-ssr-->' });

      expect(await ask('/missing')).toMatchObject({
        status: 404, body: '<head><title>Not found</title></head><b>$& $\' $` $$</b>', headers: { 'content-type': 'text/html; charset=utf-8', 'set-cookie': ['a=1', 'b=2'], location: '/x' }
      });
      expect(await ask('/old')).toMatchObject({ status: 308, body: '', headers: { location: '/new', vary: 'Cookie' } });
    });

    it('sends the parts of a page as they are ready, a page failing meanwhile ending there', async () => {
      render.mockImplementation(async url => ({ html: '<p></p>', status: 203, stream: url === '/' ? streamOf('<i>1</i>', '<i>2</i>') : streamOf('<i>1</i>', new Error('failed')) }));
      const ask = await start(SINGLE_BUILD);

      expect(await ask('/')).toMatchObject({ status: 203, body: '<html><body><p></p><i>1</i><i>2</i></body></html>' });
      await expect(ask('/failing')).rejects.toThrow('aborted');
    });

    it('answers the root component with a 500 when a page fails, or when Node refuses its status or a header', async () => {
      render.mockImplementation(async url => {
        if (url === '/fail%c3%a9?token=1') {
          throw new Error('boom');
        }

        return url === '/status' ? { html: '', status: 99999 } : { html: '', location: '/a\r\nb', status: 302, headers: { 'X-A': 'b' } };
      });
      const ask = await start(SINGLE_BUILD);

      for (const url of ['/fail%c3%a9?token=1', '/status', '/header']) {
        const answer = await ask(url);
        expect(answer, url).toMatchObject({ status: 500, statusMessage: 'Internal Server Error', body: '<html><body><app-root></app-root></body></html>' });
        expect(answer.headers).not.toHaveProperty('x-a');
      }

      const lines = vi.mocked(console.error).mock.calls.map(line => format(...line));
      expect(lines).toEqual(['/fail%c3%a9', '/status', '/header'].map(path => expect.stringContaining(`@xaendar/common: the page ${path} failed, answered with a 500: `)));
      expect(lines[0]).toContain('Error: boom');
    });

    it('answers the root component with a 500 when the entry gives no page, telling it', async () => {
      const ask = await start(SINGLE_BUILD);
      render.mockResolvedValueOnce(undefined as unknown as RenderedPage);

      expect(await ask('/')).toMatchObject({ status: 500, body: '<html><body><app-root></app-root></body></html>' });
      expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.any(String), '/', expect.objectContaining({ message: expect.stringContaining('render(url) gave no page') }));
    });

    it('sends the cookies a page had set before it failed, for no cache to keep, never the ones of another page failing with the same error nor its other headers', async () => {
      const error = new Error('boom');
      render.mockImplementation(async (url, request) => {
        if (url === '/unwritable') {
          return { html: '', headers: { 'X-A': 'b', 'Set-Cookie': ['session=new', 'refused=\u0001'] }, jsonLd: [{ price: 10n }] };
        }

        url === '/renewed' && _keepFailedPageCookies(request, { 'cache-control': 'public', 'set-cookie': ['session=new; Path=/', 'theme=dark'] });
        throw error;
      });
      const ask = await start(SINGLE_BUILD);

      const renewed = await ask('/renewed');
      expect(renewed).toMatchObject({ status: 500, body: '<html><body><app-root></app-root></body></html>', headers: { 'set-cookie': ['session=new; Path=/', 'theme=dark'], 'cache-control': 'no-store' } });
      const other = await ask('/other');
      expect(other).toMatchObject({ status: 500, headers: { 'cache-control': 'private, no-cache' } });
      expect(other.headers).not.toHaveProperty('set-cookie');
      const unwritable = await ask('/unwritable');
      expect(unwritable).toMatchObject({ status: 500, headers: { 'set-cookie': ['session=new'], 'cache-control': 'no-store' } });
      expect(unwritable.headers).not.toHaveProperty('x-a');
      // The error of the page, not what carries it
      expect(vi.mocked(console.error).mock.calls[0].at(-1)).toBe(error);
    });

    it('answers the root component with a 500 when the document of a page cannot be written, whole or in parts', async () => {
      render.mockImplementation(async url => ({ html: '<p></p>', headers: { 'X-A': 'b' }, jsonLd: [{ price: 10n }], ...(url === '/parts' && { stream: streamOf('<i>1</i>') }) }));
      const ask = await start(SINGLE_BUILD);

      for (const url of ['/whole', '/parts']) {
        const answer = await ask(url);
        expect(answer, url).toMatchObject({ status: 500, body: '<html><body><app-root></app-root></body></html>' });
        expect(answer.headers).not.toHaveProperty('x-a');
      }

      expect(console.error).toHaveBeenCalledTimes(2);
    });

    it('ends the parts of a page answered with a 500, whose head cannot be written or whose status is refused', async () => {
      const cancel = vi.fn();
      render.mockImplementation(async url => ({ html: '<p></p>', stream: new ReadableStream({ cancel }), ...(url === '/head' ? { htmlAttributes: { 'x onload': '1' } } : { status: 1000 }) }));
      const ask = await start(SINGLE_BUILD);

      expect((await ask('/head')).status).toBe(500);
      expect(cancel).toHaveBeenCalledTimes(1);
      expect((await ask('/status')).status).toBe(500);
      expect(cancel).toHaveBeenCalledTimes(2);
    });

    it('writes no body for a HEAD request or a status without one, which a server may refuse, ending the parts of the page', async () => {
      const cancel = vi.fn(() => Promise.reject(new Error('cancelled')));
      render.mockImplementation(async url => ({
        html: '<p></p>',
        ...(url === '/parts' && { stream: new ReadableStream({ cancel }) }),
        ...(url === '/refused' && { headers: { Trailer: 'X-A' } }),
        ...(/^\/\d/.test(url) && { status: Number(url.slice(1)) })
      }));
      const port = await listen(await createRequestHandler({ dist: await writeFiles(SINGLE_BUILD), fallback: '' }), { rejectNonStandardBodyWrites: true });
      const ask = async (path: string, method: string) => {
        const answer = await fetch(`http://localhost:${port}${path}`, { method });
        return [answer.status, answer.headers.get('content-type'), await answer.text()];
      };

      const type = 'text/html; charset=utf-8';
      expect(await ask('/whole', 'HEAD')).toEqual([200, type, '']);
      expect(await ask('/204', 'GET')).toEqual([204, type, '']);
      expect(await ask('/304', 'GET')).toEqual([304, type, '']);
      expect(await ask('/parts', 'HEAD')).toEqual([200, type, '']);
      expect(cancel).toHaveBeenCalledOnce();
      expect(console.error).not.toHaveBeenCalled();
      expect(await ask('/refused', 'HEAD')).toEqual([500, type, '']);
      expect(console.error).toHaveBeenCalledOnce();
    });

    it('leaves the answer to the code around the handler when it sent one while the page rendered', async () => {
      const handler = await createRequestHandler({ dist: await writeFiles(SINGLE_BUILD), fallback: '' });
      const handled = new Array<Promise<void>>();
      const cancel = vi.fn();
      const port = await listen(async (request, response) => {
        render.mockImplementation(async () => {
          response.writeHead(503).end('late');
          return { html: '<p></p>', stream: new ReadableStream({ cancel }) };
        });
        handled.push(handler(request, response));
      });

      const answer = await fetch(`http://localhost:${port}/`);
      expect([answer.status, await answer.text()]).toEqual([503, 'late']);
      await expect(handled[0]).resolves.toBeUndefined();
      expect(cancel).toHaveBeenCalledOnce();
      expect(console.error).not.toHaveBeenCalled();
    });

    it('aborts the page of a visitor leaving, answering and reporting nothing', async () => {
      const aborted = new Promise<void>(resolve => render.mockImplementation((_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => {
        reject(signal.reason);
        resolve();
      }))));
      const port = await listen(await createRequestHandler({ dist: await writeFiles(SINGLE_BUILD), fallback: '' }));
      const request = sendRequest({ port, path: '/' }).on('error', () => undefined);
      request.end();
      await vi.waitFor(() => expect(render).toHaveBeenCalled());
      request.destroy();

      await aborted;
      await new Promise(resolve => setImmediate(resolve));
      expect(console.error).not.toHaveBeenCalled();
    });

    it('renders no page for a visitor who left while the files were read', async () => {
      const handler = await createRequestHandler({ dist: await writeFiles(SINGLE_BUILD), fallback: '' });
      let answered: Promise<void> | undefined;
      const port = await listen(async (request, response) => {
        const setHeader = response.setHeader.bind(response);
        // The first thing the handler does once the turn of the request comes
        response.setHeader = (name, value) => {
          response.destroy();
          return setHeader(name, value);
        };
        answered = handler(request, response);
      });

      await expect(new Promise((resolve, reject) => sendRequest({ port, path: '/' }, resolve).on('error', reject).end())).rejects.toThrow();
      await answered;
      expect(render).not.toHaveBeenCalled();
    });

    it('prepares one answer at a time for the requests of a connection, sent in their order', async () => {
      const answers = new Array<(html: string) => void>();
      render.mockImplementation(() => new Promise(resolve => answers.push(resolve)));
      const port = await listen(await createRequestHandler({ dist: await writeFiles(SINGLE_BUILD), fallback: '' }));
      let received = '';
      const socket = connect(port, 'localhost').on('data', chunk => void (received += chunk));
      socket.write('GET /a HTTP/1.1\r\nHost: a\r\n\r\n'.repeat(3));

      for (const count of [1, 2, 3]) {
        await vi.waitFor(() => expect(answers).toHaveLength(count));
        await new Promise(resolve => setTimeout(resolve, 5));
        expect(render).toHaveBeenCalledTimes(count);
        answers[count - 1](`answer ${count}`);
      }

      await vi.waitFor(() => expect(received.match(/answer \d/g)).toEqual(['answer 1', 'answer 2', 'answer 3']));
      socket.destroy();
    });

    it('answers nothing on a connection closed before the turn of its request', async () => {
      const handler = await createRequestHandler({ dist: await writeFiles(SINGLE_BUILD), fallback: '' });
      const setHeader = vi.fn();
      await handler({ socket: { destroyed: true } } as unknown as IncomingMessage, { once: vi.fn(), setHeader } as unknown as ServerResponse);

      expect(setHeader).not.toHaveBeenCalled();
    });

    it('serves the files of the build, a dot in their path or not, a 404 for a missing one, and renders any other path', async () => {
      const ask = await start({ ...SINGLE_BUILD, 'client/legal/terms.html': 'terms', 'client/LICENSE': 'license', 'client/empty.css': '' });

      expect(await ask('/app.js?v=1')).toMatchObject({ status: 200, body: 'app' });
      expect(await ask('/legal/terms.html')).toMatchObject({ body: 'terms', headers: { 'content-type': 'text/html; charset=utf-8' } });
      expect(await ask('/LICENSE')).toMatchObject({ body: 'license', headers: { 'content-type': 'application/octet-stream' } });
      expect(await ask('/empty.css')).toMatchObject({ status: 200, body: '', headers: { 'content-length': '0' } });
      expect(await ask('/other.js')).toMatchObject({ status: 404, body: '' });
      for (const url of ['/legal', '/legal/', '/%E0%A4%A', '/other.html', '/other.bin', '/app.js/more', '/a%00b', `/${'a'.repeat(300)}`]) {
        expect((await ask(url)).body, url).toBe(`<html><body><p>${url}</p></body></html>`);
      }

      expect(console.error).not.toHaveBeenCalled();
    });

    it('renders no page for the request of a page, which no API answers, telling it, and still gives it the files', async () => {
      const ask = await start({ ...SINGLE_BUILD, 'client/users.json': '[]' });
      const headers = { 'x-xaendar-page': '1' };

      expect(await ask('/users.json', headers)).toMatchObject({ status: 200, body: '[]' });
      expect(console.error).not.toHaveBeenCalled();
      expect(await ask('/api/me?token=secret', headers)).toMatchObject({ status: 404, headers: { 'cache-control': 'no-store' }, body: '' });
      expect(render).not.toHaveBeenCalled();
      expect(vi.mocked(console.error).mock.calls).toEqual([[expect.stringMatching(/^@xaendar\/common: a page requested \/api\/me, which no API answers: /)]]);
      expect(await ask('/api/me')).toMatchObject({ status: 200 });
    });

    it('reads the name of a file from its path decoded, and as it is when it cannot be', async () => {
      const ask = await start({ ...SINGLE_BUILD, 'client/logo.svg': 'logo', 'client/100%.txt': 'all' });

      expect(await ask('/logo%2Esvg')).toMatchObject({ body: 'logo', headers: { 'content-type': 'image/svg+xml' } });
      expect(await ask('/100%.txt')).toMatchObject({ body: 'all', headers: { 'content-type': 'text/plain; charset=utf-8' } });
      expect((await ask('/other%2Esvg')).status).toBe(404);
      expect(render).not.toHaveBeenCalled();
    });

    it('answers a 500 for a file the server cannot read, telling why, and still renders the pages', async () => {
      const ask = await start(SINGLE_BUILD);
      opening.error = Object.assign(new Error('too many open files'), { code: 'EMFILE' });

      expect(await ask('/app.js')).toMatchObject({ status: 500, body: '' });
      expect(console.error).toHaveBeenCalledWith(opening.error);
      expect(await ask('/about')).toMatchObject({ status: 200, body: '<html><body><p>/about</p></body></html>' });
    });

    it.each([
      ['robots.txt', 'text/plain; charset=utf-8'],
      ['sitemap.xml', 'application/xml'],
      ['guide.pdf', 'application/pdf'],
      ['module.mjs', 'text/javascript'],
      ['module.wasm', 'application/wasm'],
      ['intro.mp4', 'video/mp4'],
      ['logo.SVG', 'image/svg+xml']
    ])('sends %s as %s, which the browser reads it as, and a 404 without it', async (name, type) => {
      const ask = await start({ ...SINGLE_BUILD, [`client/${name}`]: 'x' });

      expect((await ask(`/${name}`)).headers['content-type']).toBe(type);
      expect((await ask(`/missing/${name}`)).status).toBe(404);
      expect(render).not.toHaveBeenCalled();
    });

    it('sends a file with its length, the part a Range asks for unless the file changed since, and no body for HEAD', async () => {
      const text = 'video '.repeat(100_000);
      const ask = await start({ ...SINGLE_BUILD, 'client/video': text });

      const whole = await ask('/video');
      expect(whole).toMatchObject({ status: 200, body: text, headers: { 'content-length': `${text.length}`, 'accept-ranges': 'bytes' } });
      expect(await ask('/video', { range: 'bytes=1-4', 'if-range': whole.headers.etag! })).toMatchObject({ status: 206, body: 'ideo', headers: { 'content-length': '4', 'content-range': `bytes 1-4/${text.length}` } });
      expect(await ask('/video', { range: 'bytes=-2' })).toMatchObject({ status: 206, body: 'o ' });
      expect(await ask('/video', { range: `bytes=${text.length}-` })).toMatchObject({ status: 416, body: '', headers: { 'content-range': `bytes */${text.length}` } });
      expect(await ask('/video', { range: 'bytes=1-4', 'if-range': '"older"' })).toMatchObject({ status: 200, body: text });
      expect(await ask('/video', { range: 'bytes=1-4' }, 'HEAD')).toMatchObject({ status: 200, body: '', headers: { 'content-length': `${text.length}` } });
    });

    it('sends a file again only once it changed, whatever part of it is asked for', async () => {
      const ask = await start(SINGLE_BUILD);
      const etag = (await ask('/app.js')).headers.etag!;

      for (const held of [etag, `W/${etag}`, `"older", ${etag}`, '*']) {
        expect(await ask('/app.js', { 'if-none-match': held, range: 'bytes=0-1' }), held).toMatchObject({ status: 304, body: '', headers: { etag } });
      }

      expect(await ask('/app.js', { 'if-none-match': etag }, 'HEAD')).toMatchObject({ status: 304, body: '' });
      expect(await ask('/app.js', { 'if-none-match': '"older"' })).toMatchObject({ status: 200, body: 'app' });
      expect(await ask('/app.js', { 'if-none-match': etag }, 'POST')).toMatchObject({ status: 200, body: 'app' });
    });

    it('goes on when a visitor leaves a file halfway', async () => {
      const port = await listen(await createRequestHandler({ dist: await writeFiles({ ...SINGLE_BUILD, 'client/video': 'video '.repeat(1_000_000) }), fallback: '' }));
      await new Promise<void>((resolve, reject) => sendRequest({ port, path: '/video' }, response => response.once('data', () => {
        response.on('error', () => undefined);
        response.destroy();
        resolve();
      })).on('error', reject).end());

      expect(await (await fetch(`http://localhost:${port}/app.js`)).text()).toBe('app');
      expect(console.error).not.toHaveBeenCalled();
    });

    it('refuses a path going up out of the build, also encoded so that the URL keeps it', async () => {
      const ask = await start({ ...SINGLE_BUILD, 'client/client-old/secret.js': 'public', 'client-old/secret.js': 'secret', 'client.txt': 'secret' });

      expect((await ask('/%2e%2e/client-old/secret.js')).body).toBe('public');
      for (const url of ['/..%2Fclient-old%2Fsecret.js', '/..%2Fclient.txt', '/..%2F..%2F..%2Fetc%2Fpasswd', '/..']) {
        expect((await ask(url)).body, url).not.toContain('secret');
      }
    });

    it('never serves the template, by its name or by another one reading it', async () => {
      const ask = await start({ ...SINGLE_BUILD, 'client/INDEX.HTML': 'other', 'client/copy': TEMPLATE, 'client/same-size': TEMPLATE.replace('xd', 'ab'), 'client/about/index.html': '<h1>About</h1>' });

      for (const url of ['/index.html', '/INDEX.HTML', '/%69ndex.html', '/copy']) {
        expect((await ask(url)).body, url).toContain(`<p>${url}</p>`);
      }

      expect((await ask('/same-size')).body).toBe(TEMPLATE.replace('xd', 'ab'));
      expect((await ask('/about/index.html')).body).toBe('<h1>About</h1>');
    });

    it('renders into the index.html of the build of the browser without a copy in the one of the server, as in a build of Vite alone', async () => {
      const ask = await start({ 'server/entry-server.js': ENTRY, 'client/index.html': '<main><!--xd-ssr--></main>' });

      expect((await ask('/about')).body).toBe('<main><p>/about</p></main>');
    });

    it('answers below the folder of the <base href> of the template, giving the entry the whole path', async () => {
      const ask = await start({
        ...SINGLE_BUILD,
        'server/index.html': '<base href="/shop/"><!--xd-ssr-->',
        'server/prerendered.json': JSON.stringify({ pages: { '/shop/about': { file: 'about/index.html' } } }),
        'client/about/index.html': 'about'
      });

      expect(await ask('/shop/')).toMatchObject({ status: 200, body: '<base href="/shop/"><p>/shop/</p>' });
      expect((await ask('/shop/data/1?a=1')).body).toContain('<p>/shop/data/1?a=1</p>');
      expect(await ask('/shop/about')).toMatchObject({ status: 200, body: 'about' });
      expect(await ask('/shop/app.js')).toMatchObject({ status: 200, headers: { 'content-type': 'text/javascript' } });
      expect(await ask('/shop?a=1')).toMatchObject({ status: 308, headers: { location: '/shop/?a=1' }, body: '' });
      render.mockClear();
      for (const path of ['/', '/data/1', '/shopping', '/index.html', '/shop/index.html']) {
        expect((await ask(path)).status, path).toBe(path === '/shop/index.html' ? 200 : 404);
      }

      // The files a `base` of Vite other than the folder has the pages load
      expect((await ask('/app.js')).status).toBe(200);
      expect(render).toHaveBeenCalledOnce();
    });

    it('does not start without a template, a render, or with a file it cannot read or parse', async () => {
      await expect(start({ 'server/entry-server.js': ENTRY })).rejects.toThrow('ENOENT');
      await expect(start({ ...SINGLE_BUILD, 'server/entry-server.js': 'export const other = 1;' })).rejects.toThrow('dist/server/entry-server.js does not export render(url): export the function rendering a page on the server from src/entry-server.ts');
      await expect(start({ 'server/entry-server.js': ENTRY, 'server/index.html/': '' })).rejects.toThrow('EISDIR');
      for (const build of ['server', 'client']) {
        await expect(start({ 'server/entry-server.js': ENTRY, [`${build}/index.html`]: '<body></body>' })).rejects.toThrow(`${join(build, 'index.html')} holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified`);
      }

      await expect(start({ ...SINGLE_BUILD, 'server/prerendered.json/': '' })).rejects.toThrow('EISDIR');
      await expect(start({ ...SINGLE_BUILD, 'server/prerendered.json': '{' })).rejects.toThrow(SyntaxError);
    });
  });

  describe('with the pages xd prerender wrote', () => {
    /**
     * The files of a build `xd prerender` wrote: the page of `/` in place of the `index.html` of the build of the browser, a page
     * answering 203 with its headers, a redirect page, a `404.html` and `prerendered.json`.
     */
    const PRERENDERED_BUILD: Readonly<Record<string, string>> = {
      ...SINGLE_BUILD,
      'client/index.html': '<main>home</main>',
      'client/en/guide/index.html': '<main>guide</main>',
      'client/search/index.html': '<main>tea</main>',
      'client/café/index.html': '<main>café</main>',
      'client/old/index.html': '<meta http-equiv="refresh" content="0; url=/en/guide">',
      'client/404.html': '<main>not found</main>',
      'client/legal/terms.html': '<main>terms</main>',
      'server/prerendered.json': JSON.stringify({
        pages: {
          '/': { file: 'index.html' },
          '/en/guide': { file: 'en/guide/index.html', status: 203, headers: { 'Cache-Control': 'max-age=300', 'content-type': 'text/plain' } },
          '/search?q=tea': { file: 'search/index.html' },
          '/caf%C3%A9': { file: 'café/index.html' }
        },
        hidden: ['old/index.html', '404.html']
      })
    };

    it('answers each at its route, with its status and its headers, rendering nothing', async () => {
      const ask = await start(PRERENDERED_BUILD);

      expect(await ask('/')).toMatchObject({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<main>home</main>' });
      expect(await ask('/en/guide')).toMatchObject({ status: 203, headers: { 'cache-control': 'max-age=300', 'content-type': 'text/html; charset=utf-8' }, body: '<main>guide</main>' });
      expect((await ask('/search?q=tea')).body).toBe('<main>tea</main>');
      expect((await ask('/caf%C3%A9')).body).toBe('<main>café</main>');
      // The path a server gives the entry
      expect((await ask('/x/../en/guide')).body).toBe('<main>guide</main>');
      expect(render).not.toHaveBeenCalled();
    });

    it('renders any other query string, slash or encoding of a route, and the ones whose guards read the request', async () => {
      const ask = await start(PRERENDERED_BUILD);

      for (const url of ['/search?q=mate', '/search', '/en/guide/', '/caf%c3%a9', '/en/guide?utm_source=mail', '/old']) {
        expect((await ask(url)).body, url).toContain(`<p>${url}</p>`);
      }
    });

    it('never serves the files of the pages by their path, under another case or in NFD too', async () => {
      const ask = await start({ ...PRERENDERED_BUILD, 'client/EN/GUIDE/INDEX.HTML': 'guide', 'client/cafe\u0301/index.html': 'café', 'client/Index.html': 'home' });

      for (const url of ['/index.html', '/Index.html', '/en/guide/index.html', '/EN/GUIDE/INDEX.HTML', '/caf%C3%A9/index.html', '/cafe%CC%81/index.html', '/old/index.html', '/404.html']) {
        expect((await ask(url)).body, url).toContain(`<p>${url}</p>`);
      }

      expect((await ask('/legal/terms.html')).body).toBe('<main>terms</main>');
    });

    it('never serves the files of the pages by another name Windows opens them under: a last separator, a stream, a short name', async () => {
      const ask = await start({ ...PRERENDERED_BUILD, 'client/en/guide/index.html::$DATA': 'guide', 'client/~notes.txt': 'notes' });
      // A link is the only other name of a file the other systems have
      const client = join(folders.at(-1)!, 'client');
      await symlink(join(client, 'en', 'guide'), join(client, 'GUIDE~1'), 'junction');
      const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
      Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });

      try {
        for (const url of ['/en/guide/index.html/', `/en/guide/index.html${encodeURIComponent(sep)}`, '/en/guide/index.html::$DATA', '/GUIDE~1/index.html', '/GUIDE~2/index.html']) {
          expect((await ask(url)).body, url).toContain(`<p>${url}</p>`);
        }

        expect((await ask('/~notes.txt')).body).toBe('notes');
      } finally {
        Object.defineProperty(process, 'platform', platform);
      }
    });

    it('renders a route whose file is outside of the build of the browser, or missing, and a 500 for a header Node refuses', async () => {
      const ask = await start({
        ...PRERENDERED_BUILD,
        'server/prerendered.json': JSON.stringify({ pages: { '/escape': { file: '../server/index.html' }, '/gone': { file: 'gone/index.html' }, '/bad': { file: '404.html', headers: { 'X-Bad': 'a\r\nb' } } } })
      });

      expect((await ask('/escape')).body).toContain('<p>/escape</p>');
      expect((await ask('/gone')).body).toContain('<p>/gone</p>');
      expect(await ask('/bad')).toMatchObject({ status: 500, body: '<html><body><app-root></app-root></body></html>' });
      expect(console.error).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.objectContaining({ code: 'ERR_INVALID_CHAR' }));
    });
  });

  describe('of a project with a build for each language', () => {
    /**
     * Writes the entry of a language, whose pages tell what they are given.
     *
     * @param locale - The language.
     * @returns Its source.
     */
    function writeEntry(locale: string): string {
      return `export const render = async (url, request) => {
        if (url.endsWith('/fail')) {
          throw new Error('boom');
        }

        if (url.endsWith('/stop')) {
          process.exit();
        }

        if (url.endsWith('/nothing')) {
          return;
        }

        if (url.endsWith('/unposted')) {
          return { html: '', headers: { 'set-cookie': ['session=new'] }, jsonLd: [{ price: () => 1 }] };
        }

        if (url.endsWith('/renewed')) {
          request.cookies = ['session=new'];
          throw new Error('boom');
        }

        if (url.endsWith('/timer') || url.endsWith('/crash') || url.endsWith('/late')) {
          setTimeout(() => { throw new Error('crash'); }, 20);
        }

        if (url.endsWith('/crash') || url.endsWith('/late')) {
          // As for the memory of the worker running out, which no listener catches
          process.removeAllListeners('uncaughtException');
        }

        return url.endsWith('/wait') || url.endsWith('/crash')
          ? new Promise((_, reject) => request.signal.addEventListener('abort', () => reject(new Error('left'))))
          : { html: '<p>${locale} ' + url + ' ' + request.headers.get('cookie') + '</p>', stream: url.includes('/parts') ? new ReadableStream({ start: controller => { controller.enqueue('<i></i>'); url.includes('open') || controller.close(); } }) : undefined };
      };`;
    }

    /**
     * Gives the files of a project built in English and Italian, the Italian one without the copy of its template.
     *
     * @param extra - The files it adds, or replaces.
     * @param base - The base of the project.
     * @returns The files, by path.
     */
    function createFiles(extra: Record<string, string> = {}, base = '/'): Record<string, string> {
      return {
        'i18n.json': JSON.stringify({ sourceLocale: 'en', locales: ['en', 'it'], base }),
        'en/server/entry-server.js': writeEntry('en'),
        'en/server/index.html': '<html lang="en"><!--xd-ssr--></html>',
        'en/client/index.html': '',
        'it/server/entry-server.js': writeEntry('it'),
        'it/client/index.html': '<html lang="it"><!--xd-ssr--></html>',
        'it/client/assets/app.js': 'ciao',
        ...extra
      };
    }

    beforeEach(async () => {
      workers.common = pathToFileURL(join(await writeFiles({ 'common.mjs': 'export const toRenderedPage = page => { if (!page) { throw new Error(\'gave no page\'); } return page; }; export const toPageRequest = (url, headers, _secure, signal) => new Request(new URL(url, \'http://localhost\'), { headers: { cookie: headers.cookie ?? \'none\' }, signal }); export const _readFailedPageCookies = request => request.cookies; export const _setCookiesOf = headers => headers[\'set-cookie\'];' }), 'common.mjs')).href;
    });

    it.each([
      ['it-IT,it;q=0.9,en;q=0.8', '/it/?a=1'],
      ['fr, en;q=0.5', '/en/?a=1'],
      [undefined, '/en/?a=1']
    ])('redirects the root to the language of Accept-Language %s, to %s, varying on it', async (header, location) => {
      const ask = await start(createFiles());

      expect(await ask('/?a=1', header === undefined ? {} : { 'accept-language': header })).toMatchObject({ status: 302, headers: { location, vary: 'Accept-Language' } });
      expect(workers.started).toHaveLength(0);
    });

    it('renders the pages of a language in its template, in a worker of its own started once, for the request', async () => {
      const ask = await start(createFiles());

      expect((await ask('/it/about?x=1', { cookie: 'a=1' })).body).toBe('<html lang="it"><p>it /it/about?x=1 a=1</p></html>');
      expect((await ask('/it/parts')).body).toBe('<html lang="it"><p>it /it/parts none</p></html><i></i>');
      expect((await ask('/en/')).body).toBe('<html lang="en"><p>en /en/ none</p></html>');
      expect(workers.started.map(worker => worker.name)).toEqual(['dist/it/server/entry-server.js', 'dist/en/server/entry-server.js']);
    });

    it('serves the files of a language below its prefix, never its template nor a file of another', async () => {
      const ask = await start(createFiles());

      expect(await ask('/it/assets/app.js')).toMatchObject({ status: 200, body: 'ciao', headers: { 'content-type': 'text/javascript' } });
      expect((await ask('/it/assets/other.js')).status).toBe(404);
      expect((await ask('/it/index.html')).body).toContain('<p>it /it/index.html');
      expect((await ask('/it/..%2F..%2Fen/client/index.html')).body).toContain('<p>it ');
    });

    it('serves the languages below the base of the build, whatever it ends with, a 404 for any other path, and redirects a language without its slash', async () => {
      const ask = await start(createFiles({}, '/app'));

      expect((await ask('/app/', { 'accept-language': 'it' })).headers.location).toBe('/app/it/');
      expect((await ask('/app?a=1', { 'accept-language': 'it' })).headers.location).toBe('/app/it/?a=1');
      expect(await ask('/app/it?a=1')).toMatchObject({ status: 308, headers: { location: '/app/it/?a=1' } });
      expect((await ask('/app/it/')).body).toContain('<p>it /app/it/ none</p>');
      for (const url of ['/', '/apps', '/it/', '/app/de/', '/app/italian/', '/app/assets/app.js']) {
        expect((await ask(url)).status, url).toBe(404);
      }
    });

    it('answers the pages xd prerender wrote, rendering nothing', async () => {
      const ask = await start(createFiles({
        'it/server/prerendered.json': JSON.stringify({ pages: { '/it/about': { file: 'about/index.html', status: 203, headers: { 'X-Page': 'about' } } } }),
        'it/client/about/index.html': 'about'
      }));

      expect(await ask('/it/about')).toMatchObject({ status: 203, body: 'about', headers: { 'x-page': 'about' } });
      expect(workers.started).toHaveLength(0);
    });

    it('answers a 500 for a language that is not built, looking for it again, and serves the others', async () => {
      const { 'it/client/index.html': template, ...files } = createFiles();
      const dist = await writeFiles(files);
      const port = await listen(await createRequestHandler({ dist, fallback: '' }));

      expect((await fetch(`http://localhost:${port}/it/`)).status).toBe(500);
      expect((await fetch(`http://localhost:${port}/en/`)).status).toBe(200);
      await writeFile(join(dist, 'it/client/index.html'), template);
      expect((await fetch(`http://localhost:${port}/it/`)).status).toBe(200);
    });

    it('answers the root component with a 500 when a page fails or its worker stops, another worker rendering the next', async () => {
      const ask = await start(createFiles());

      for (const url of ['/it/fail', '/it/stop', '/it/crash', '/it/nothing']) {
        expect(await ask(url), url).toMatchObject({ status: 500, body: '<html lang="it"><app-root></app-root></html>' });
      }

      expect((await ask('/it/')).status).toBe(200);
      expect(workers.started).toHaveLength(3);
      expect(console.error).toHaveBeenNthCalledWith(1, expect.any(String), '/it/fail', expect.objectContaining({ message: expect.stringContaining('boom') }));
      expect(console.error).toHaveBeenNthCalledWith(2, expect.any(String), '/it/stop', expect.objectContaining({ message: 'The worker rendering dist/it/server/entry-server.js stopped' }));
      expect(console.error).toHaveBeenNthCalledWith(4, expect.any(String), '/it/nothing', expect.objectContaining({ message: expect.stringContaining('gave no page') }));
    });

    it('sends the cookies a page had set before it failed in its worker, or could not leave it', async () => {
      const ask = await start(createFiles());

      expect(await ask('/it/unposted')).toMatchObject({ status: 500, headers: { 'set-cookie': ['session=new'], 'cache-control': 'no-store' } });
      vi.mocked(console.error).mockClear();
      expect(await ask('/it/renewed')).toMatchObject({ status: 500, body: '<html lang="it"><app-root></app-root></html>', headers: { 'set-cookie': ['session=new'], 'cache-control': 'no-store' } });
      expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.any(String), '/it/renewed', expect.objectContaining({ message: expect.stringContaining('boom') }));
    });

    it('goes on with the worker after an error in a timer of a component', async () => {
      const ask = await start(createFiles());

      expect((await ask('/it/timer')).status).toBe(200);
      await new Promise(resolve => setTimeout(resolve, 60));
      expect((await ask('/it/')).status).toBe(200);
      expect(workers.started).toHaveLength(1);
    });

    it('reports what stops a worker while no page waits, another one rendering the next', async () => {
      const ask = await start(createFiles());

      expect((await ask('/it/late')).status).toBe(200);
      await vi.waitFor(() => expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: 'crash' })));
      expect((await ask('/it/')).status).toBe(200);
      expect(workers.started).toHaveLength(2);
    });

    it('ends the pages being streamed when their worker stops, reporting them, for the browser to load what is missing', async () => {
      const port = await listen(await createRequestHandler({ dist: await writeFiles(createFiles()), fallback: '' }));
      const { body } = await fetch(`http://localhost:${port}/it/parts?open`);
      const reader = body!.pipeThrough(new TextDecoderStream()).getReader();
      let received = '';
      while (!received.includes('<i></i>')) {
        received += (await reader.read()).value;
      }

      const failed = await fetch(`http://localhost:${port}/it/stop`);

      expect(failed.status).toBe(500);
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        received += part.value;
      }

      expect(received).toBe('<html lang="it"><p>it /it/parts?open none</p></html><i></i>');
      expect(console.error).toHaveBeenCalledTimes(2);
      expect(console.error).toHaveBeenCalledWith('@xaendar/common: the page %s ended without the parts still to come:', '/it/parts', expect.objectContaining({ message: expect.stringContaining('stopped') }));
    });

    it('leaves the pages of the next worker alone when the one before it, failed already, ends', async () => {
      const ask = await start(createFiles());
      await ask('/it/');
      workers.started[0].emit('error', new Error('crash'));
      const page = ask('/it/');
      await vi.waitFor(() => expect(workers.started).toHaveLength(2), { interval: 1 });
      workers.started[0].emit('exit');

      expect((await page).status).toBe(200);
    });

    it('reports the file to fix when the entry of a language exports no render', async () => {
      const ask = await start(createFiles({ 'it/server/entry-server.js': 'export const other = 1;' }));

      expect((await ask('/it/')).status).toBe(500);
      expect(console.error).toHaveBeenCalledWith(expect.any(String), '/it/', expect.objectContaining({ message: expect.stringContaining('dist/it/server/entry-server.js does not export render(url)') }));
    });

    it('aborts the page of a visitor leaving, reporting nothing, and goes on with the others', async () => {
      const port = await listen(await createRequestHandler({ dist: await writeFiles(createFiles()), fallback: '' }));
      const request = sendRequest({ port, path: '/it/wait' }).on('error', () => undefined);
      request.end();
      await vi.waitFor(() => expect(workers.started).toHaveLength(1));
      request.destroy();

      expect((await fetch(`http://localhost:${port}/it/`)).status).toBe(200);
      expect(console.error).not.toHaveBeenCalled();
    });
  });

  describe('of a project with every language in one build', () => {
    /**
     * Gives the files of a project built in English, Italian and Arabic, each language below its prefix.
     *
     * @param extra - The files it adds, or replaces.
     * @param base - The base of the project.
     * @returns The files, by path.
     */
    function createPrefixed(extra: Record<string, string> = {}, base = '/'): Record<string, string> {
      return {
        'i18n.json': JSON.stringify({ sourceLocale: 'en', locales: ['en', 'it', 'ar'], base, mode: 'runtime', url: 'prefix' }),
        'server/entry-server.js': ENTRY,
        'server/en/index.html': '<html lang="en"><!--xd-ssr--></html>',
        'server/it/index.html': '<html lang="it"><!--xd-ssr--></html>',
        'server/ar/index.html': '<html lang="ar" dir="rtl"><!--xd-ssr--></html>',
        'client/assets/app.js': 'app',
        ...extra
      };
    }

    /**
     * The files of a project whose languages share their URLs.
     */
    const SHARED_BUILD: Readonly<Record<string, string>> = {
      ...SINGLE_BUILD,
      'i18n.json': JSON.stringify({ sourceLocale: 'en', locales: ['en', 'it', 'pt-BR'], base: '/', mode: 'runtime', url: 'none' })
    };

    it('renders each page in the language its path is below, in the template of the language, redirecting the root and a language without its slash', async () => {
      const ask = await start(createPrefixed({}, '/app'));

      expect(await ask('/app/', { 'accept-language': 'it' })).toMatchObject({ status: 302, headers: { location: '/app/it/', vary: 'Accept-Language' } });
      expect(await ask('/app/it?a=1')).toMatchObject({ status: 308, headers: { location: '/app/it/?a=1' } });
      const [italian, arabic] = await Promise.all([ask('/app/it/about?x=1'), ask('/app/ar/')]);
      expect(italian.body).toBe('<html lang="it"><p>/app/it/about?x=1 it /app/it/</p></html>');
      expect(arabic.body).toBe('<html lang="ar" dir="rtl"><p>/app/ar/ ar /app/ar/</p></html>');
      expect(italian.headers).not.toHaveProperty('vary');
    });

    it('serves the files the languages share below the base, a 404 for any other path below no language, and never a template', async () => {
      const ask = await start(createPrefixed({ 'client/it/index.html': 'page', 'client/copy.html': '<html lang="it"><!--xd-ssr--></html>', 'secret.txt': 'secret' }, '/app/'));

      expect(await ask('/app/assets/app.js')).toMatchObject({ status: 200, body: 'app' });
      for (const url of ['/assets/app.js', '/app/it/other.js', '/app/copy.html', '/app/IT/index.html', '/app/..%2Fsecret.txt', '/app/fr/', '/app/italian/', '/it/']) {
        expect((await ask(url)).status, url).toBe(404);
      }

      expect((await ask('/app/it/index.html')).body).toContain('<p>/app/it/index.html it /app/it/</p>');
    });

    it('answers the pages xd prerender wrote, and the root component in the language asked for when a page fails', async () => {
      const ask = await start(createPrefixed({
        'server/prerendered.json': JSON.stringify({ pages: { '/it/about': { file: 'it/about/index.html' } } }),
        'client/it/about/index.html': 'about'
      }));

      expect((await ask('/it/about')).body).toBe('about');
      expect(render).not.toHaveBeenCalled();
      render.mockRejectedValue(new Error('boom'));
      expect(await ask('/ar/')).toMatchObject({ status: 500, body: '<html lang="ar" dir="rtl"><app-root></app-root></html>' });
    });

    it.each([
      [{ cookie: 'sid=1; locale=it', 'accept-language': 'pt' }, 'it'],
      [{ cookie: 'locale=PT-br' }, 'pt-BR'],
      [{ cookie: 'locale=de', 'accept-language': 'it' }, 'it'],
      [{ cookie: 'mylocale=it' }, 'en'],
      [{ 'accept-language': 'pt-BR,en;q=0.5' }, 'pt-BR'],
      [{}, 'en']
    ])('renders a page for %o in %s when the languages share their URLs, varying on both headers', async (headers, locale) => {
      const ask = await start(SHARED_BUILD);

      const page = await ask('/', headers as Record<string, string>);
      expect(page).toMatchObject({ status: 200, headers: { vary: 'Cookie, Accept-Language' } });
      expect(page.body).toBe(`<html lang="${locale}"><body><p>/ ${locale} undefined</p></body></html>`);
    });

    it('answers the pages of languages sharing their URLs below the folder of the <base href>, and its files alone out of it', async () => {
      const ask = await start({ ...SHARED_BUILD, 'server/index.html': '<base href="/shop/"><!--xd-ssr-->' });

      expect((await ask('/shop/a')).body).toContain('<p>/shop/a en undefined</p>');
      expect(await ask('/shop')).toMatchObject({ status: 308, headers: { location: '/shop/' } });
      expect((await ask('/a')).status).toBe(404);
      expect((await ask('/app.js')).status).toBe(200);
    });

    it('answers the prerendered pages in the source language alone, and varies a redirect too', async () => {
      const ask = await start({ ...SHARED_BUILD, 'server/prerendered.json': JSON.stringify({ pages: { '/': { file: 'index.html' } } }), 'client/index.html': 'home' });

      expect(await ask('/')).toMatchObject({ body: 'home', headers: { vary: 'Cookie, Accept-Language' } });
      expect((await ask('/', { cookie: 'locale=it' })).body).toContain('<p>/ it undefined</p>');
      render.mockResolvedValue({ html: '', status: 302, location: '/new' });
      expect(await ask('/old')).toMatchObject({ status: 302, headers: { vary: 'Cookie, Accept-Language', location: '/new' } });
    });

    it.each([
      [{ vary: 'X-Device' }, 'X-Device, Cookie, Accept-Language'],
      [{ VARY: ['Origin', 'cookie'] }, 'Origin, cookie, Accept-Language'],
      [{ Vary: '' }, 'Cookie, Accept-Language'],
      [{ Vary: 'Origin, *' }, '*']
    ])('adds the headers telling the language to the ones a page and a redirect vary on, %o', async (headers, vary) => {
      const ask = await start(SHARED_BUILD);

      render.mockResolvedValue({ html: '', headers });
      expect((await ask('/')).headers.vary).toBe(vary);
      render.mockResolvedValue({ html: '', status: 302, location: '/new', headers });
      expect(await ask('/old')).toMatchObject({ status: 302, headers: { vary, location: '/new' } });
    });

    it('does not start without the template of a language or a render', async () => {
      const { 'server/it/index.html': _template, ...files } = createPrefixed();

      await expect(start(files)).rejects.toThrow('ENOENT');
      await expect(start(createPrefixed({ 'server/entry-server.js': '' }))).rejects.toThrow('does not export render(url, request, options)');
    });
  });
});
