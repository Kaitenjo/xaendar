import { EventEmitter } from 'node:events';
import { Writable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { _keepFailedPageCookies, type RenderedPage } from '@xaendar/common';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

vi.mock('@xaendar/language-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/language-core')>();
  return {
    ...actual,
    disposeLanguageService: vi.fn()
  };
});

vi.mock('@xaendar/compiler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/compiler')>();
  return {
    ...actual,
    clearComponentMembersCache: vi.fn()
  };
});

vi.mock('../../registry/dependency-registry/dependency-registry', () => ({
  clearDependencyRegistry: vi.fn()
}));

vi.mock('../../registry/import-registry/import-registry', () => ({
  clearImportRegistry: vi.fn()
}));

vi.mock('../../registry/metadata-registry/metadata-registry', () => ({
  clearMetadataRegistry: vi.fn()
}));

vi.mock('../../registry/style-registry/style-registry', () => ({
  clearStyleRegistry: vi.fn()
}));

vi.mock('../../registry/template-registry/template-registry', () => ({
  clearTemplateRegistry: vi.fn()
}));

vi.mock('../../registry/transform-registry/transform-registry', () => ({
  clearTransformRegistry: vi.fn()
}));

vi.mock('../../utils/catalog-updates/catalog-updates.utils', () => ({
  followCatalogs: vi.fn(() => vi.fn())
}));

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn()
}));

import { clearComponentMembersCache } from '@xaendar/compiler';
import { disposeLanguageService } from '@xaendar/language-core';
import { readFile } from 'node:fs/promises';
import type { MinimalPluginContextWithoutEnvironment, ViteDevServer } from 'vite';
import { clearDependencyRegistry } from '../../registry/dependency-registry/dependency-registry';
import { clearImportRegistry } from '../../registry/import-registry/import-registry';
import { clearMetadataRegistry } from '../../registry/metadata-registry/metadata-registry';
import { clearStyleRegistry } from '../../registry/style-registry/style-registry';
import { clearTemplateRegistry } from '../../registry/template-registry/template-registry';
import { clearTransformRegistry } from '../../registry/transform-registry/transform-registry';
import { followCatalogs } from '../../utils/catalog-updates/catalog-updates.utils';
import { resolvePosixPath } from '../../utils/path/path.utils';
import { createConfigureServerHook } from './configure-server';

/**
 * Builds a fresh `XaendarPluginState` with mocked `setLogger`/`logError`, for a test to assert on.
 *
 * @returns The mocked plugin state.
 */
function createState(): XaendarPluginState {
  return {
    host: {} as XaendarPluginState['host'],
    compilerOptions: {} as XaendarPluginState['compilerOptions'],
    projectFileNames: [],
    customElements: [],
    strictEvents: true,
    security: {},
    styles: [],
    minifyStyles: false,
    isBuild: false,
    root: '/project',
    staticReport: false,
    logInfo: vi.fn(),
    setLogger: vi.fn(),
    logError: vi.fn(),
    strategies: {} as XaendarPluginState['strategies']
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createConfigureServerHook()', () => {
  it('sets the active logger from the server config', () => {
    const state = createState();
    const hook = createConfigureServerHook(state);
    const logger = { info: vi.fn() };

    hook.call({} as unknown as MinimalPluginContextWithoutEnvironment, { config: { logger }, httpServer: null } as unknown as ViteDevServer);

    expect(state.setLogger).toHaveBeenCalledWith(logger);
  });

  it('serves the panel of the devtools with their option', () => {
    const use = vi.fn();
    const server = { config: { logger: {} }, httpServer: null, middlewares: { use } } as unknown as ViteDevServer;
    createConfigureServerHook({ ...createState(), devtools: true }).call({} as unknown as MinimalPluginContextWithoutEnvironment, server);

    expect(use).toHaveBeenCalledExactlyOnceWith(expect.any(Function));
  });

  it('watches the sources of the libraries of the workspace, where a file may be created', () => {
    const add = vi.fn();
    const libraries = [
      { name: '@acme/ui', root: '/project/libs/ui', entry: '/project/libs/ui/src/public-api.ts', ssr: false, customElements: [] },
      { name: '@acme/forms', root: '/project/libs/forms', entry: '/project/libs/forms/index.ts', ssr: false, customElements: [] }
    ];
    const server = { config: { logger: {} }, httpServer: null, watcher: { add } } as unknown as ViteDevServer;
    createConfigureServerHook({ ...createState(), libraries }).call({} as unknown as MinimalPluginContextWithoutEnvironment, server);

    expect(add).toHaveBeenCalledExactlyOnceWith(['/project/libs/ui/src', '/project/libs/forms']);
  });

  it('does nothing else when there is no httpServer (e.g. middleware mode)', () => {
    const state = createState();
    const hook = createConfigureServerHook(state);

    expect(() => {
      hook.call({} as unknown as MinimalPluginContextWithoutEnvironment, { config: { logger: {} }, httpServer: null } as unknown as ViteDevServer);
    }).not.toThrow();

    expect(clearTemplateRegistry).not.toHaveBeenCalled();
  });

  it('clears every registry and the mark of the dev server, disposes the language service and resets the logger on server close', () => {
    const state = createState();
    const hook = createConfigureServerHook(state);
    const handlers: Record<string, () => void> = {};
    const httpServer = { on: vi.fn((event: string, cb: () => void) => { handlers[event] = cb; }) };

    hook.call({} as unknown as MinimalPluginContextWithoutEnvironment, { config: { logger: {} }, httpServer } as unknown as ViteDevServer);

    expect(httpServer.on).toHaveBeenCalledWith('close', expect.any(Function));

    (globalThis as Record<symbol, unknown>)[Symbol.for('xaendar.devServer')] = true;
    handlers.close();

    expect(clearTemplateRegistry).toHaveBeenCalledTimes(1);
    expect(clearStyleRegistry).toHaveBeenCalledTimes(1);
    expect(clearImportRegistry).toHaveBeenCalledTimes(1);
    expect(clearMetadataRegistry).toHaveBeenCalledTimes(1);
    expect(clearDependencyRegistry).toHaveBeenCalledTimes(1);
    expect(clearTransformRegistry).toHaveBeenCalledTimes(1);
    expect(clearComponentMembersCache).toHaveBeenCalledTimes(1);
    expect(disposeLanguageService).toHaveBeenCalledTimes(1);
    expect(state.setLogger).toHaveBeenLastCalledWith(undefined);
    expect(state.server).toBeUndefined();
    expect(Symbol.for('xaendar.devServer') in globalThis).toBe(false);
  });

  it('keeps the logger, the server and the mark of the next server Vite configures before closing the one it restarts', () => {
    const state = createState();
    const hook = createConfigureServerHook(state);
    const closes = new Array<() => void>();
    const createServer = () => ({ config: { logger: {} }, httpServer: { on: vi.fn((_event: string, close: () => void) => { closes.push(close); }) } }) as unknown as ViteDevServer;
    const [first, second] = [createServer(), createServer()];

    hook.call({} as unknown as MinimalPluginContextWithoutEnvironment, first);
    hook.call({} as unknown as MinimalPluginContextWithoutEnvironment, second);
    (globalThis as Record<symbol, unknown>)[Symbol.for('xaendar.devServer')] = true;
    closes[0]();

    // What the first server filled is still cleared: the next one starts from a clean state
    expect(clearTransformRegistry).toHaveBeenCalledTimes(1);
    expect(disposeLanguageService).toHaveBeenCalledTimes(1);
    expect(state.server).toBe(second);
    expect(state.setLogger).toHaveBeenLastCalledWith(second.config.logger);
    expect(Symbol.for('xaendar.devServer') in globalThis).toBe(true);

    closes[1]();
    expect(state.server).toBeUndefined();
    expect(state.setLogger).toHaveBeenLastCalledWith(undefined);
    expect(Symbol.for('xaendar.devServer') in globalThis).toBe(false);
  });

  it('keeps the dev server, adding no middleware when the plugin does not render on the server', () => {
    const state = createState();
    const server = { config: { logger: {} }, httpServer: null } as unknown as ViteDevServer;

    const post = createConfigureServerHook(state).call({} as unknown as MinimalPluginContextWithoutEnvironment, server);

    expect(state.server).toBe(server);
    expect(post).toBeUndefined();
  });

  describe('rendering on the server', () => {
    /**
     * A request handled by the middleware, with its response.
     */
    type Exchange = {
      response: { statusCode: number, setHeader: ReturnType<typeof vi.fn>, end: ReturnType<typeof vi.fn> },
      next: ReturnType<typeof vi.fn>
    };

    /**
     * Configures a dev server whose entry renders the page with the given function, returning the middleware the plugin adds.
     */
    function configure(render: ((url: string, ...rest: never[]) => Promise<string | RenderedPage>) | undefined, i18nRuntime?: XaendarPluginState['i18nRuntime']) {
      const middlewares = new Array<(request: unknown, response: unknown, next: unknown) => Promise<void>>();
      const server = {
        config: { logger: {}, root: '/project/src' },
        httpServer: null,
        watcher: { add: vi.fn() },
        middlewares: { use: vi.fn((middleware: typeof middlewares[number]) => middlewares.push(middleware)) },
        transformIndexHtml: vi.fn(async (_url: string, html: string) => html.replace('<head>', '<head><script type="module" src="/@vite/client"></script>')),
        ssrLoadModule: vi.fn(async () => ({ render })),
        ssrFixStacktrace: vi.fn()
      };
      const state = { ...createState(), ssr: { entry: 'entry-server.ts' }, i18nRuntime };
      const post = createConfigureServerHook(state).call({} as unknown as MinimalPluginContextWithoutEnvironment, server as unknown as ViteDevServer) as () => void;
      post();

      /**
       * Sends a request to the middleware, recording its original URL as the server of Vite does unless told otherwise.
       */
      const request = async (method: string, accept: string | undefined, url = '/about', recordsOriginalUrl = true, encrypted = false, headers = {}): Promise<Exchange> => {
        const response = { statusCode: 0, setHeader: vi.fn(), end: vi.fn() };
        const next = vi.fn();
        await middlewares.at(-1)!({ method, headers: { accept, host: 'localhost:5173', ...headers }, originalUrl: recordsOriginalUrl ? url : undefined, url, socket: { encrypted } }, response, next);
        return { response, next };
      };

      return { server, request, middlewares };
    }

    /**
     * The locales of an application holding them all.
     */
    const createRuntime = (bases?: Record<string, string>) => ({ sourceLocale: 'en', locales: ['en', 'it'], bases, files: new Set(['/project/locale/it.json']) }) as unknown as XaendarPluginState['i18nRuntime'];

    beforeEach(() => {
      vi.mocked(readFile).mockResolvedValue('<html><head></head><body><!--xd-ssr--></body></html>' as never);
    });

    it('renders a page asking for HTML with the entry, in place of the outlet of index.html transformed by the plugins', async () => {
      const { server, request } = configure(async url => `<app-root>${url}</app-root>`);

      const { response, next } = await request('GET', 'text/html,application/xhtml+xml');

      expect(readFile).toHaveBeenCalledWith(resolvePosixPath('/project/src', 'index.html'), 'utf-8');
      expect(server.ssrLoadModule).toHaveBeenCalledWith(resolvePosixPath('/project/src', 'entry-server.ts'));
      expect(response.statusCode).toBe(200);
      expect(response.setHeader).toHaveBeenCalledWith('Content-Type', 'text/html');
      expect(response.end).toHaveBeenCalledWith('<html><head><script type="module" src="/@vite/client"></script></head><body><app-root>/about</app-root></body></html>');
      expect(next).not.toHaveBeenCalled();
    });

    it('answers the status and the title of the page the entry renders', async () => {
      vi.mocked(readFile).mockResolvedValue('<html><head><title>App</title></head><body><!--xd-ssr--></body></html>' as never);
      const { request } = configure(async () => ({ html: '<missing-page></missing-page>', status: 404, title: 'Not found · Shop' }));

      const { response } = await request('GET', 'text/html');

      expect(response.statusCode).toBe(404);
      expect(response.setHeader).toHaveBeenCalledWith('Content-Type', 'text/html');
      expect(response.end).toHaveBeenCalledWith('<html><head><script type="module" src="/@vite/client"></script><title>Not found · Shop</title></head><body><missing-page></missing-page></body></html>');
    });

    it('sends the parts of a page as they are ready, the browser leaving ending the rendering', async () => {
      const cancel = vi.fn();
      const { middlewares } = configure(async url => ({
        html: '<p></p>',
        stream: new ReadableStream({
          start: controller => {
            controller.enqueue('<i>1</i>');
            url === '/' && controller.close();
          },
          cancel
        })
      }));
      const send = async (url: string) => {
        const chunks = new Array<string>();
        const response = Object.assign(new Writable({
          write: (chunk, _encoding, done) => {
            chunks.push(String(chunk));
            done();
          }
        }), { setHeader: vi.fn() });
        await middlewares.at(-1)!({ method: 'GET', headers: { accept: 'text/html' }, originalUrl: url, url, socket: {} }, response, vi.fn());
        return { chunks, response };
      };

      const { chunks } = await send('/');
      await vi.waitFor(() => expect(chunks).toEqual(['<html><head><link rel="modulepreload" href="/@vite/client"></head><body><p></p><script async type="module" src="/@vite/client"></script>', '<i>1</i>', '</body></html>']));
      const left = await send('/left');
      await vi.waitFor(() => expect(left.chunks).toHaveLength(2));
      left.response.destroy();
      await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
    });

    it('gives the entry the request and answers the headers of the page', async () => {
      const render = vi.fn(async (_url: string, _request?: Request) => ({ html: '', headers: { 'Cache-Control': 'no-store' } }));
      const { request } = configure(render);

      const { response } = await request('GET', 'text/html', '/account?tab=a');

      const given = render.mock.calls[0][1]!;
      expect(given.url).toBe('http://localhost:5173/account?tab=a');
      expect(given.headers.get('accept')).toBe('text/html');
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });

    it('gives the entry a request on https when the dev server serves over TLS', async () => {
      const render = vi.fn(async (_url: string, _request?: Request) => '');
      const { request } = configure(render);

      await request('GET', 'text/html', '/account', true, true);

      expect(render.mock.calls[0][1]!.url).toBe('https://localhost:5173/account');
    });

    it('gives the entry the locale of the path of the page and its base in an application holding every locale, transforming the page as the one of the root', async () => {
      const render = vi.fn(async () => '<app-root></app-root>');
      const { server, request, middlewares } = configure(render, createRuntime({ en: '/en/', it: '/it/' }));

      const { response } = await request('GET', 'text/html', '/it/about?tab=a');

      expect(followCatalogs).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.objectContaining({ files: new Set(['/project/locale/it.json']) }));
      // The one leading the pages to the path of a locale comes first
      expect(middlewares).toHaveLength(2);
      expect(server.transformIndexHtml).toHaveBeenCalledWith('/index.html', expect.any(String), '/it/about?tab=a');
      expect(render).toHaveBeenCalledWith('/it/about?tab=a', expect.any(Request), { locale: 'it', base: '/it/' });
      expect(response.setHeader).not.toHaveBeenCalledWith('Vary', expect.anything());
    });

    it('gives it the locale the user remembers or prefers when the URLs do not tell it, the answer varying with both', async () => {
      const render = vi.fn(async () => '<app-root></app-root>');
      const { request, middlewares } = configure(render, createRuntime());

      const { response } = await request('GET', 'text/html', '/about', true, false, { 'accept-language': 'it-IT' });

      expect(middlewares).toHaveLength(1);
      expect(render).toHaveBeenCalledWith('/about', expect.any(Request), { locale: 'it' });
      expect(response.setHeader).toHaveBeenCalledWith('Vary', 'Cookie, Accept-Language');
    });

    it('follows the catalog of an application compiled in one locale until the server closes, leading its pages nowhere', () => {
      const httpServer = new EventEmitter();
      const server = { config: { logger: {} }, httpServer, watcher: { add: vi.fn() }, middlewares: { use: vi.fn() } } as unknown as ViteDevServer;
      const state = { ...createState(), i18nLocale: { files: new Set(['/project/locale/it.json']), messageModules: new Set<string>() } };
      const stop = vi.fn();
      vi.mocked(followCatalogs).mockReturnValueOnce(stop);

      expect(createConfigureServerHook(state).call({} as unknown as MinimalPluginContextWithoutEnvironment, server)).toBeUndefined();
      expect(followCatalogs).toHaveBeenLastCalledWith(state, state.i18nLocale);
      expect(stop).not.toHaveBeenCalled();

      httpServer.emit('close');
      expect(stop).toHaveBeenCalledOnce();
    });

    it('leads the pages of an application rendering in the browser only to the path of a locale', () => {
      const middlewares = { use: vi.fn() };
      const server = { config: { logger: {} }, httpServer: null, watcher: { add: vi.fn() }, middlewares } as unknown as ViteDevServer;
      const start = (i18nRuntime: XaendarPluginState['i18nRuntime']) => createConfigureServerHook({ ...createState(), i18nRuntime }).call({} as unknown as MinimalPluginContextWithoutEnvironment, server) as (() => void) | undefined;

      start(createRuntime({ en: '/en/', it: '/it/' }))!();
      expect(middlewares.use).toHaveBeenCalledExactlyOnceWith(expect.any(Function));
      expect(start(createRuntime())).toBeUndefined();
    });

    it('answers 200 for a page without status, and a redirect with its location and no body', async () => {
      const { request } = configure(async url => url === '/old' ? { html: '', status: 302, location: '/new?from=old' } : { html: '<app-root></app-root>' });

      const page = await request('GET', 'text/html');
      const redirect = await request('GET', 'text/html', '/old');

      expect(page.response.statusCode).toBe(200);
      expect(redirect.response.statusCode).toBe(302);
      expect(redirect.response.setHeader).toHaveBeenCalledWith('Location', '/new?from=old');
      expect(redirect.response.setHeader).not.toHaveBeenCalledWith('Content-Type', 'text/html');
      expect(redirect.response.end).toHaveBeenCalledWith();
    });

    it.each([
      ['its local address', { local: ['http://localhost:5174/shop/'], network: ['http://192.168.1.7:5174/shop/'] }, 'http://localhost:5174'],
      ['its address of the network when it has no local one', { local: [], network: ['https://192.168.1.7:5174/'] }, 'https://192.168.1.7:5174'],
      ['true when Vite does not know its address', null, true]
    ])('marks the dev server on globalThis before evaluating the entry with %s, never the host of the request', async (_title, resolvedUrls, mark) => {
      const devServer = Symbol.for('xaendar.devServer');
      let marked: unknown;
      const { server, request } = configure(async () => {
        marked = (globalThis as Record<symbol, unknown>)[devServer];
        return '';
      });
      Object.assign(server, { resolvedUrls });

      try {
        await request('GET', 'text/html');
        expect(marked).toBe(mark);
      } finally {
        delete (globalThis as Record<symbol, unknown>)[devServer];
      }
    });

    it('renders the URL of the request when no original one is recorded', async () => {
      const { request } = configure(async url => `<app-root>${url}</app-root>`);

      const { response } = await request('GET', 'text/html', '/team', false);

      expect(response.end).toHaveBeenCalledWith(expect.stringContaining('<app-root>/team</app-root>'));
    });

    it('renders the path of the request with its query string, on the origin of any base it is resolved against', async () => {
      const { server, request } = configure(async url => `<app-root>${url}</app-root>`);

      const { response } = await request('GET', 'text/html', '//evil.com/products?id=42#reviews');

      expect(server.transformIndexHtml).toHaveBeenCalledWith('/index.html', expect.any(String), '/evil.com/products?id=42');
      expect(response.end).toHaveBeenCalledWith(expect.stringContaining('<app-root>/evil.com/products?id=42</app-root>'));
    });

    it('transforms the page of any path as the one of the root, where its relative URLs lead', async () => {
      const { server, request } = configure(async () => '');

      await request('GET', 'text/html', '/users/5');

      expect(server.transformIndexHtml).toHaveBeenCalledExactlyOnceWith('/index.html', expect.any(String), '/users/5');
    });

    it('keeps as they are the sequences with a dollar in the text of a page', async () => {
      const page = '<p>$& $\' $` $$</p>';
      const { request } = configure(async () => page);

      const { response } = await request('GET', 'text/html');

      expect(response.end).toHaveBeenCalledWith(`<html><head><script type="module" src="/@vite/client"></script></head><body>${page}</body></html>`);
    });

    it('renders the page for the ones that are no browser, and for a fetch asking for HTML', async () => {
      const { request } = configure(async () => '<app-root></app-root>');

      const answers = [
        await request('HEAD', '*/*'),
        await request('GET', '*/*'),
        await request('GET', undefined),
        await request('GET', '*/*', '/about', true, false, { 'sec-fetch-mode': 'navigate' }),
        await request('GET', 'text/html', '/about', true, false, { 'sec-fetch-mode': 'cors' })
      ];

      for (const { response, next } of answers) {
        expect(next).not.toHaveBeenCalled();
        expect(response.statusCode).toBe(200);
      }
    });

    it('leaves to the next middleware a request not asking for HTML, and one a page sends', async () => {
      const { server, request } = configure(async () => '');

      const post = await request('POST', 'text/html');
      const json = await request('GET', 'application/json');
      const own = await request('GET', 'text/html', '/partial', true, false, { 'x-xaendar-page': '1' });
      const script = await request('GET', '*/*', '/missing.js', true, false, { 'sec-fetch-mode': 'no-cors' });
      const data = await request('GET', '*/*', '/api/users', true, false, { 'sec-fetch-mode': 'cors' });

      expect(own.next).toHaveBeenCalledWith();
      expect(post.next).toHaveBeenCalledWith();
      expect(json.next).toHaveBeenCalledWith();
      expect(script.next).toHaveBeenCalledWith();
      expect(data.next).toHaveBeenCalledWith();
      expect(server.ssrLoadModule).not.toHaveBeenCalled();
    });

    it('fixes the stack trace of an error of the rendering, handing it to the next middleware', async () => {
      const error = new Error('render failed');
      const { server, request } = configure(async () => {
        throw error;
      });

      const { response, next } = await request('GET', 'text/html');

      expect(server.ssrFixStacktrace).toHaveBeenCalledWith(error);
      expect(next).toHaveBeenCalledWith(error);
      expect(response.end).not.toHaveBeenCalled();
    });

    it('hands to the next middleware an error naming the entry when it does not export render', async () => {
      const { server, request } = configure(undefined);

      const { response, next } = await request('GET', 'text/html');

      const error = expect.objectContaining({ message: 'entry-server.ts does not export render(url): export the function rendering a page on the server' });
      expect(server.ssrFixStacktrace).toHaveBeenCalledWith(error);
      expect(next).toHaveBeenCalledWith(error);
      expect(response.end).not.toHaveBeenCalled();
    });

    it('hands to the next middleware what the rendering throws, with no stack trace to fix when it is not an error', async () => {
      const { server, request } = configure(async () => {
        throw 'render failed';
      });

      const { next } = await request('GET', 'text/html');

      expect(server.ssrFixStacktrace).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith('render failed');
    });

    it('sends the cookies a page had set before it failed with the page of the error', async () => {
      const { request } = configure(async (_url: string, page?: Request) => {
        _keepFailedPageCookies(page!, { 'set-cookie': ['session=new'] });
        throw new Error('render failed');
      });

      const { next, response } = await request('GET', 'text/html');

      expect(response.setHeader).toHaveBeenCalledExactlyOnceWith('Set-Cookie', ['session=new']);
      expect(next).toHaveBeenCalledOnce();
    });
  });
});
