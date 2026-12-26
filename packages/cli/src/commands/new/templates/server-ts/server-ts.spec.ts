import { validateHeaderName, validateHeaderValue } from 'node:http';
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { fillPageTemplate, isRedirectPage, type RenderedPage, streamPageTemplate, toPageRequest, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { describe, expect, it, vi } from 'vitest';
import { serverTs } from './server-ts';

/**
 * The folder of the project, holding \`server.ts\`.
 */
const APP_DIR = resolve('/app');

/**
 * The folder of the build of the browser the server reads.
 */
const CLIENT_DIR = resolve('/app/dist/client');

/**
 * The template of the pages, the `index.html` of the build.
 */
const TEMPLATE = '<body><!--xd-ssr--></body>';

/**
 * Runs the function of the generated server reading the files of the build, as the server runs it.
 *
 * @param files - The files the build holds, relative to its folder: reading one gives its path, or the content it is
 * given with. `index.html` holds the template of the pages.
 * @param folders - The folders the build holds, relative to its folder, which cannot be read as a file.
 * @returns A function reading the file the path of a URL names.
 */
function createReadBuildFile(files: (string | [name: string, content: string])[], folders: string[] = []): (url: string) => Promise<string | undefined> {
  const content = serverTs('my-app-root');
  const source = ['async function readBuildFile', 'function isInBuild', 'function fileKey'].map(name => new RegExp(`${name}[\\s\\S]+?\\n}\\n`).exec(content)![0]).join('');
  const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
  const contents = new Map(files.map(file => {
    const [name, content] = typeof file === 'string' ? [file, undefined] : file;
    const path = join(CLIENT_DIR, name);
    return [path, content ?? (name === 'index.html' ? TEMPLATE : path)];
  }));
  const folderPaths = new Set(folders.map(folder => join(CLIENT_DIR, folder)));
  const readFile = async (path: string): Promise<Buffer> => {
    if (folderPaths.has(path)) {
      throw new Error(`EISDIR: ${path}`);
    }

    const content = contents.get(path);
    if (content === undefined) {
      throw new Error(`ENOENT: ${path}`);
    }

    return Buffer.from(content);
  };
  const readBuildFile = new Function('CLIENT_DIR', 'CLIENT_INDEX', 'templateFile', 'prerenderedFiles', 'join', 'normalize', 'relative', 'isAbsolute', 'sep', 'readFile', `${outputText}\nreturn readBuildFile;`)(
    CLIENT_DIR, join(CLIENT_DIR, 'index.html'), Buffer.from(TEMPLATE), new Set(), join, normalize, relative, isAbsolute, sep, readFile
  ) as (pathname: string) => Promise<Buffer | undefined>;
  return async url => (await readBuildFile(new URL(url, 'http://localhost').pathname))?.toString();
}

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
 * Runs the whole generated server, as Node runs it once the project is built, on files given in place of the ones of
 * the project, and gives its handler of the requests.
 *
 * @param files - The files of the project, by path from its folder (\`dist/client/index.html\`): their content, or the
 * error reading them throws. Any other file is missing.
 * @param render - The \`render\` the entry built for the server exports.
 * @returns A promise resolving, once the server starts, to a function answering a request for a URL.
 */
async function startServer(
  files: Record<string, string | Error>,
  render: (url: string, request?: Request) => Promise<string | RenderedPage> = async url => `<p>${url}</p>`
): Promise<(url: string, prepare?: (response: FakeResponse) => void) => Promise<FakeResponse>> {
  const { outputText } = transpileModule(serverTs('my-app-root'), { compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ESNext } });
  // The module as the body of a function: its imports given as parameters, the handler returned rather than listening
  const body = outputText
    .replace(/^import .+\n/gm, '')
    .replaceAll('import.meta.dirname', 'APP_DIR')
    .replaceAll('import.meta.url', 'APP_URL')
    .replace('await import(SERVER_ENTRY)', 'await importEntry(SERVER_ENTRY)')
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
  const imports = {
    process: { env: {}, on: PROCESS_ON },
    APP_DIR,
    APP_URL: pathToFileURL(join(APP_DIR, 'server.ts')).href,
    importEntry: async () => ({ render }),
    readFile,
    fillPageTemplate,
    isRedirectPage,
    streamPageTemplate,
    Readable,
    pipeline,
    toPageRequest,
    toRenderedPage,
    toSameOriginPath,
    extname,
    isAbsolute,
    join,
    normalize,
    relative,
    resolve,
    sep
  };
  const AsyncFunction = (async () => undefined).constructor as new (...parameters: string[]) => (...values: unknown[]) => Promise<unknown>;
  const handler = await new AsyncFunction(...Object.keys(imports), body)(...Object.values(imports)) as (request: unknown, response: FakeResponse) => Promise<void>;
  return async (url, prepare) => {
    const response = createResponse();
    prepare?.(response);
    await handler({ url, headers: { host: 'localhost' } }, response);
    return response;
  };
}

/**
 * Gives an error of the file system with its code, as \`readFile\` throws it.
 *
 * @param code - The code of the error.
 * @returns The error.
 */
function fileSystemError(code: string): Error {
  return Object.assign(new Error(`${code}: failed`), { code });
}

describe('serverTs()', () => {
  it('aborts the page of a visitor leaving, answering and reporting nothing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let leave: () => void;
    const answer = await startServer({ 'dist/client/index.html': TEMPLATE }, async (_url, request) => {
      leave();
      throw request!.signal.reason;
    });
    const response = await answer('/a', response => {
      leave = () => response.close!();
    });

    expect(response.status).toBeUndefined();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('renders no page for a visitor who left while the files were read', async () => {
    const render = vi.fn(async () => '');
    const answer = await startServer({ 'dist/client/index.html': TEMPLATE }, render);
    const response = await answer('/a', response => {
      response.destroyed = true;
    });

    expect(response.status).toBeUndefined();
    expect(render).not.toHaveBeenCalled();
  });

  it('keeps running after a rejection nothing handles, reporting it', async () => {
    PROCESS_ON.mockClear();
    await startServer({ 'dist/client/index.html': TEMPLATE, 'dist/client/app.js': 'x' });
    const [event, report] = PROCESS_ON.mock.calls[0];
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    report('refused');

    expect(event).toBe('unhandledRejection');
    expect(error).toHaveBeenCalledWith('refused');
    error.mockRestore();
  });

  it('keeps a rendered page out of the shared caches, and has the browser read every file as its type', async () => {
    const answer = await startServer({ 'dist/client/index.html': TEMPLATE, 'dist/client/app.js': 'x' });

    expect((await answer('/a')).defaults).toEqual({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
    expect((await answer('/app.js')).defaults).toEqual({ 'X-Content-Type-Options': 'nosniff' });
  });

  it('renders the pages with the entry built for the server, in place of the outlet of the index.html of the build', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const TEMPLATE = resolve(import.meta.dirname, \'dist/server/index.html\');');
    expect(content).toContain('const CLIENT_INDEX = join(CLIENT_DIR, \'index.html\');');
    expect(content).toContain('const template = templateFile.toString(\'utf-8\');');
    expect(content).toContain('(await import(SERVER_ENTRY)).render;');
    expect(content).toContain('response.end(document ?? fillPageTemplate(template, \'<!--xd-ssr-->\', page));');
  });

  it('imports the entry built for the server by its URL next to the server, which TypeScript does not resolve before the build', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const SERVER_ENTRY = new URL(\'./dist/server/entry-server.js\', import.meta.url).href;');
    expect(content).not.toContain('import(\'./dist/server/entry-server.js\')');
  });

  it('answers a page with its status, its HTML and its title, a redirect with its location and no body', () => {
    const content = serverTs('my-app-root');
    const source = /function sendPage[\s\S]+?\n}\n/.exec(content)![0] + /function headersBut[\s\S]+?\n}\n/.exec(content)![0];
    const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
    const sendPage = new Function('template', 'fillPageTemplate', 'isRedirectPage', `${outputText}\nreturn sendPage;`)(
      '<head><title>App</title></head><body><!--xd-ssr--></body>', fillPageTemplate, isRedirectPage
    ) as (response: unknown, page: RenderedPage) => void;
    const answer = (page: RenderedPage) => {
      const response = { writeHead: vi.fn(() => response), end: vi.fn() };
      sendPage(response, page);
      return response;
    };
    const text = '<p>$& $\' $` $$</p>';

    const page = answer({ html: text });
    expect(page.writeHead).toHaveBeenCalledWith(200, { 'Content-Type': 'text/html; charset=utf-8' });
    expect(page.end).toHaveBeenCalledWith(`<head><title>App</title></head><body>${text}</body>`);
    const missing = answer({ html: '<missing-page></missing-page>', status: 404, title: 'Not found' });
    expect(missing.writeHead).toHaveBeenCalledWith(404, { 'Content-Type': 'text/html; charset=utf-8' });
    expect(missing.end).toHaveBeenCalledWith('<head><title>Not found</title></head><body><missing-page></missing-page></body>');
    const redirect = answer({ html: '', status: 301, location: '/new' });
    expect(redirect.writeHead).toHaveBeenCalledWith(301, { Location: '/new' });
    expect(redirect.end).toHaveBeenCalledWith();
    const cached = answer({ html: '', headers: { 'Cache-Control': 'max-age=60', 'Content-Type': 'text/plain' } });
    expect(cached.writeHead).toHaveBeenCalledWith(200, { 'Cache-Control': 'max-age=60', 'Content-Type': 'text/html; charset=utf-8' });
    const moved = answer({ html: '', status: 308, location: '/new', headers: { Vary: 'Cookie' } });
    expect(moved.writeHead).toHaveBeenCalledWith(308, { Vary: 'Cookie', Location: '/new' });
    // the names a guard writes are in lower case: the ones the server writes itself are sent once
    const typed = answer({ html: '', headers: { 'content-type': 'text/plain', 'set-cookie': ['a=1', 'b=2'], 'location': '/x' } });
    expect(typed.writeHead).toHaveBeenCalledWith(200, { 'set-cookie': ['a=1', 'b=2'], 'location': '/x', 'Content-Type': 'text/html; charset=utf-8' });
    const sent = answer({ html: '', status: 302, location: '/new', headers: { location: '/other', 'content-type': 'text/plain' } });
    expect(sent.writeHead).toHaveBeenCalledWith(302, { 'content-type': 'text/plain', 'Location': '/new' });
  });

  it('answers the root component with a 500 when Node refuses the status or a header of a page, never throwing', () => {
    const source = /function answerPage[\s\S]+?\n}\n/.exec(serverTs('my-app-root'))![0];
    const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
    const refused = new TypeError('Invalid character in header content ["Location"]');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const answer = (headersSent: boolean) => {
      const sendPage = vi.fn().mockImplementationOnce(() => {
        throw refused;
      });
      const response = { headersSent, statusMessage: 'Found', destroy: vi.fn(), getHeaderNames: () => ['set-cookie'], removeHeader: vi.fn() };
      const answerPage = new Function('sendPage', 'FALLBACK', `${outputText}\nreturn answerPage;`)(sendPage, '<my-app-root></my-app-root>') as (response: unknown, page: RenderedPage) => void;
      answerPage(response, { html: '', status: 302, location: '/a\r\nb' });
      return { sendPage, response };
    };

    const fallback = answer(false);
    expect(fallback.sendPage).toHaveBeenLastCalledWith(fallback.response, { html: '<my-app-root></my-app-root>', status: 500 });
    expect(fallback.response.destroy).not.toHaveBeenCalled();
    expect(fallback.response).toHaveProperty('statusMessage', '');
    expect(fallback.response.removeHeader).toHaveBeenCalledWith('set-cookie');
    const sent = answer(true);
    expect(sent.sendPage).toHaveBeenCalledTimes(1);
    expect(sent.response.destroy).toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(refused);
    expect(serverTs('my-app-root')).toContain('\n  answerPage(response, page);\n  // Closes');
    error.mockRestore();
  });

  it('does not start when the entry built for the server does not export render, naming the file to fix', () => {
    expect(serverTs('my-app-root')).toContain([
      'if (!render) {',
      '  throw new Error(\'dist/server/entry-server.js does not export render(url): export the function rendering a page on the server from src/entry-server.ts\');',
      '}',
      '',
      'const port = Number(process.env.PORT ?? 3000);'
    ].join('\n'));
  });

  it('renders the path of the request with its query string, on the origin of any base it is resolved against', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('import { fillPageTemplate, isRedirectPage, type RenderedPage, streamPageTemplate, toPageRequest, toRenderedPage, toSameOriginPath } from \'@xaendar/common\';');
    expect(content).toContain([
      '  const url = toSameOriginPath(request.url ?? \'/\');',
      '  // A page xd prerender wrote, at the exact path and query string of its route',
      '  const written = prerendered.get(url);'
    ].join('\n'));
    expect(content).toContain('  const { pathname } = new URL(url, \'http://localhost\');');
    expect(content).toContain('page = toRenderedPage(await render(url, toPageRequest(url, request.headers, undefined, left.signal)));');
  });

  it('falls back to the root component without content, which the browser renders, with a 500', () => {
    expect(serverTs('my-app-root')).toContain('const FALLBACK = \'<my-app-root></my-app-root>\';');
    expect(serverTs('my-app-root')).toContain('page = { html: FALLBACK, status: 500 };');
  });

  it('serves the files of the build, a 404 for a missing one, and renders a page for any other path', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const content = await readBuildFile(pathname);');
    expect(content).toContain('if (extension !== \'.html\' && Object.hasOwn(CONTENT_TYPES, extension)) {\n    response.writeHead(404).end();');
    expect(content).toContain('\'.html\': \'text/html; charset=utf-8\'');
    expect(content).toContain('}).setTimeout(60_000).listen(port, () => console.log(`Listening on http://localhost:${port}`));');
  });

  it('reads the files of the build, a dot in their path or not, never index.html, a folder or a path that cannot be decoded', async () => {
    const read = createReadBuildFile(['assets/index.js', 'legal/terms.html', 'index.html', 'LICENSE'], ['assets', 'legal']);

    expect(await read('/assets/index.js')).toBe(join(CLIENT_DIR, 'assets', 'index.js'));
    expect(await read('/legal/terms.html')).toBe(join(CLIENT_DIR, 'legal', 'terms.html'));
    expect(await read('/LICENSE')).toBe(join(CLIENT_DIR, 'LICENSE'));
    expect(await read('/users/john.doe')).toBeUndefined();
    expect(await read('/index.html')).toBeUndefined();
    expect(await read('/assets')).toBeUndefined();
    expect(await read('/legal/')).toBeUndefined();
    expect(await read('/%E0%A4%A')).toBeUndefined();
  });

  it('never serves the template of the pages under another name, as a file system ignoring the case of a name reads it', async () => {
    const read = createReadBuildFile(['index.html', ['Index.html', TEMPLATE], ['INDEX.HTML', TEMPLATE], ['about/index.html', '<body><h1>About</h1></body>'], ['empty.css', '']]);

    expect(await read('/Index.html')).toBeUndefined();
    expect(await read('/INDEX.HTML')).toBeUndefined();
    expect(await read('/about/index.html')).toBe('<body><h1>About</h1></body>');
    expect(await read('/empty.css')).toBe('');
  });

  it('refuses a path going up out of the build, also encoded so that the URL keeps it, and serves the others', async () => {
    const read = createReadBuildFile(['client-old/secret.js', '../client-old/secret.js', '../../etc/passwd.txt', '../client.js']);

    expect(await read('/%2e%2e/client-old/secret.js')).toBe(join(CLIENT_DIR, 'client-old', 'secret.js'));
    expect(await read('/..%2Fclient-old%2Fsecret.js')).toBeUndefined();
    expect(await read('/..%2F..%2Fetc%2Fpasswd.txt')).toBeUndefined();
    expect(await read('/..%2Fclient.js')).toBeUndefined();
  });

  describe('the server running', () => {
    /**
     * The files of a build \`xd prerender\` wrote: the page of \`/\` in place of the \`index.html\` of the build of the
     * browser, the template copied into the build of the server, a page answering 203 with its headers, a redirect page,
     * a \`404.html\`, a file of the public folder and \`prerendered.json\`.
     */
    const PRERENDERED_BUILD: Record<string, string> = {
      'dist/server/index.html': '<main><!--xd-ssr--></main>',
      'dist/client/index.html': '<main>home</main>',
      'dist/client/en/guide/index.html': '<main>guide</main>',
      'dist/client/search/index.html': '<main>tea</main>',
      'dist/client/caf\u00e9/index.html': '<main>café</main>',
      'dist/client/old/index.html': '<meta http-equiv="refresh" content="0; url=/en/guide">',
      'dist/client/404.html': '<main>not found</main>',
      'dist/client/legal/terms.html': '<main>terms</main>',
      'dist/client/sitemap.xml': '<urlset></urlset>',
      'dist/server/prerendered.json': JSON.stringify({
        pages: {
          '/': { file: 'index.html' },
          '/en/guide': { file: 'en/guide/index.html', status: 203, headers: { 'Cache-Control': 'max-age=300', 'content-type': 'text/plain' } },
          '/search?q=tea': { file: 'search/index.html' },
          '/caf%C3%A9': { file: 'café/index.html' }
        },
        hidden: ['old/index.html', '404.html']
      })
    };

    it('renders the pages into the template the build copied into the build of the server, the index.html of the build of the browser without one', async () => {
      const copied = await startServer({ 'dist/server/index.html': '<main><!--xd-ssr--></main>', 'dist/client/index.html': '<body>home</body>' });
      expect((await copied('/about')).body).toBe('<main><p>/about</p></main>');

      // A build of Vite alone, or of an older CLI
      const alone = await startServer({ 'dist/client/index.html': '<body><!--xd-ssr--></body>' });
      expect((await alone('/about')).body).toBe('<body><p>/about</p></body>');
    });

    it('sends the parts of a page as they are ready, after its headers, a page failing meanwhile or left ending there', async () => {
      const request = await startServer({ 'dist/client/index.html': '<body><!--xd-ssr--></body>' }, async url => ({
        html: '<p></p>', status: 203, headers: { 'X-A': 'b' }, stream: url === '/' ? streamOf('<i>1</i>', '<i>2</i>') : streamOf('<i>1</i>', new Error('left'))
      }));

      const page = await request('/');
      expect([page.status, page.headers]).toEqual([203, { 'X-A': 'b', 'Content-Type': 'text/html; charset=utf-8' }]);
      await vi.waitFor(() => expect(page.body).toBe('<body><p></p><i>1</i><i>2</i></body>'));
      const left = await request('/left');
      await new Promise(resolve => setTimeout(resolve, 5));
      expect([left.status, left.body]).toEqual([203, undefined]);
    });

    it('does not start when the template cannot be read but for a missing copy', async () => {
      const refused = fileSystemError('EACCES');

      await expect(startServer({ 'dist/server/index.html': refused, 'dist/client/index.html': TEMPLATE })).rejects.toBe(refused);
      await expect(startServer({})).rejects.toThrow('ENOENT');
    });

    it('renders every page without prerendered.json, and does not start when it cannot be read or parsed', async () => {
      const render = vi.fn(async (url: string) => `<p>${url}</p>`);
      const answer = await startServer({ 'dist/client/index.html': TEMPLATE, 'dist/client/about/index.html': '<main>about</main>' }, render);

      expect((await answer('/about')).body).toBe('<body><p>/about</p></body>');
      // Without the list of the files xd prerender wrote, each one is a file of the build
      expect((await answer('/about/index.html')).body).toEqual(Buffer.from('<main>about</main>'));
      const refused = fileSystemError('EIO');
      await expect(startServer({ 'dist/client/index.html': TEMPLATE, 'dist/server/prerendered.json': refused })).rejects.toBe(refused);
      await expect(startServer({ 'dist/client/index.html': TEMPLATE, 'dist/server/prerendered.json': '{' })).rejects.toThrow(SyntaxError);
    });

    it('answers a page xd prerender wrote at its route, with its status and its headers, Content-Type written once, rendering nothing', async () => {
      const render = vi.fn(async (url: string) => `<p>${url}</p>`);
      const answer = await startServer(PRERENDERED_BUILD, render);

      const home = await answer('/');
      expect(home.status).toBe(200);
      expect(home.headers).toEqual({ 'Content-Type': 'text/html; charset=utf-8' });
      expect(home.body).toBe('<main>home</main>');
      const guide = await answer('/en/guide');
      expect(guide.status).toBe(203);
      expect(guide.headers).toEqual({ 'Cache-Control': 'max-age=300', 'Content-Type': 'text/html; charset=utf-8' });
      expect(guide.body).toBe('<main>guide</main>');
      expect((await answer('/search?q=tea')).body).toBe('<main>tea</main>');
      expect((await answer('/café')).body).toBe('<main>café</main>');
      // The path a server gives the entry
      expect((await answer('//en/../en/guide')).body).toBe('<main>guide</main>');
      expect(render).not.toHaveBeenCalled();
    });

    it.each(['/search?q=mate', '/search', '/en/guide/', '/caf%c3%a9', '/en/guide?utm_source=mail', '/unknown'])('renders %s, which xd prerender did not write', async url => {
      const render = vi.fn(async (path: string) => `<p>${path}</p>`);
      const answer = await startServer(PRERENDERED_BUILD, render);

      const response = await answer(url);

      expect(render).toHaveBeenCalledWith(url, expect.any(Request));
      expect(response.body).toBe(`<main><p>${url}</p></main>`);
    });

    it('answers the root component with a 500 when Node refuses a header prerendered.json holds', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const answer = await startServer({
        ...PRERENDERED_BUILD,
        'dist/server/prerendered.json': JSON.stringify({ pages: { '/bad': { file: 'index.html', headers: { 'X-Bad': 'a\r\nb' } } } })
      });

      const response = await answer('/bad');

      expect(response.status).toBe(500);
      expect(response.body).toBe('<main><my-app-root></my-app-root></main>');
      expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 'ERR_INVALID_CHAR' }));
      error.mockRestore();
    });

    it('renders a route whose file prerendered.json names outside of the build of the browser, or missing', async () => {
      const render = vi.fn(async (url: string) => `<p>${url}</p>`);
      const answer = await startServer({
        ...PRERENDERED_BUILD,
        'dist/server/prerendered.json': JSON.stringify({ pages: { '/escape': { file: '../server/index.html' }, '/root': { file: '/etc/passwd' }, '/gone': { file: 'gone/index.html' } } })
      }, render);

      expect((await answer('/escape')).body).toBe('<main><p>/escape</p></main>');
      expect((await answer('/root')).body).toBe('<main><p>/root</p></main>');
      expect((await answer('/gone')).body).toBe('<main><p>/gone</p></main>');
      expect(render).toHaveBeenCalledTimes(3);
    });

    it('never serves the files xd prerender wrote by their path, under another case or in NFD too, and serves the other files of the build', async () => {
      const render = vi.fn(async (url: string) => `<p>${url}</p>`);
      // A file system ignoring the case and the normalization of a name reads the files of the pages under these names
      const answer = await startServer({
        ...PRERENDERED_BUILD,
        'dist/client/EN/GUIDE/INDEX.HTML': '<main>guide</main>',
        'dist/client/cafe\u0301/index.html': '<main>café</main>',
        'dist/client/Index.html': '<main>home</main>'
      }, render);

      for (const url of ['/index.html', '/Index.html', '/en/guide/index.html', '/EN/GUIDE/INDEX.HTML', '/caf%C3%A9/index.html', '/cafe%CC%81/index.html', '/old/index.html', '/404.html']) {
        expect((await answer(url)).body).toBe(`<main><p>${url}</p></main>`);
      }

      expect((await answer('/legal/terms.html')).body).toEqual(Buffer.from('<main>terms</main>'));
      expect((await answer('/sitemap.xml')).body).toEqual(Buffer.from('<urlset></urlset>'));
    });

    it('still refuses the index.html of the build of the browser by its path, and the template by its content, after xd build', async () => {
      const answer = await startServer({
        'dist/server/index.html': TEMPLATE,
        'dist/client/index.html': TEMPLATE,
        'dist/client/INDEX.HTML': TEMPLATE,
        'dist/client/about/index.html': '<main>about</main>'
      });

      expect((await answer('/index.html')).body).toBe('<body><p>/index.html</p></body>');
      expect((await answer('/INDEX.HTML')).body).toBe('<body><p>/INDEX.HTML</p></body>');
      expect((await answer('/about/index.html')).body).toEqual(Buffer.from('<main>about</main>'));
    });
  });
});
