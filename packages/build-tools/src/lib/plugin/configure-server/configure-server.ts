import { _readFailedPageCookies, fillPageTemplate, isRedirectPage, type RenderedPage, streamPageTemplate, toPageRequest, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { clearComponentMembersCache } from '@xaendar/compiler';
import { disposeLanguageService } from '@xaendar/language-core';
import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import type { Connect, HookHandler, Plugin, ViteDevServer } from 'vite';
import { DEV_SERVER } from '../../costants/dev-server';
import { PAGE_REQUEST } from '../../costants/page-request';
import { SSR_OUTLET } from '../../costants/ssr-outlet';
import { clearDependencyRegistry } from '../../registry/dependency-registry/dependency-registry';
import { clearImportRegistry } from '../../registry/import-registry/import-registry';
import { clearMetadataRegistry } from '../../registry/metadata-registry/metadata-registry';
import { clearStyleRegistry } from '../../registry/style-registry/style-registry';
import { clearTemplateRegistry } from '../../registry/template-registry/template-registry';
import { clearTransformRegistry } from '../../registry/transform-registry/transform-registry';
import type { I18nRuntimeState } from '../../types/i18n-runtime-state.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { followCatalogs } from '../../utils/catalog-updates/catalog-updates.utils';
import { createPanelMiddleware } from '../../utils/devtools/devtools.utils';
import { createDevOrigin } from '../../utils/dev-origin/dev-origin.utils';
import { chooseRequestLocale, createLocaleMiddleware, isPageRequest } from '../../utils/locale-requests/locale-requests.utils';
import { resolvePosixPath } from '../../utils/path/path.utils';

/**
 * Vite plugin `configureServer` hook: captures the dev server and its logger and, once the
 * HTTP server closes, clears every registry, the signal members cache and the
 * language service so a fresh dev server run starts from a clean state.
 *
 * When the plugin renders on the server, it adds the middleware rendering each page (see {@link renderPage}), after
 * the ones of Vite, so that it only receives the requests no other middleware serves.
 *
 * It follows the catalogs of the application (see `followCatalogs`) and watches the sources of the libraries of the workspace (the folders of their
 * entries), which are outside of the root of Vite: it would watch the files of a library it read alone, never one created
 * later, as the template a class already names. In an application holding every locale whose URLs
 * tell it, it leads each page to the path of one before (see `createLocaleMiddleware`).
 *
 * @param state - The shared plugin state, whose logger and server are set on configure and reset on close, unless
 *   another server was configured meanwhile.
 * @returns The `configureServer` hook handler.
 */
export function createConfigureServerHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['configureServer']>> {
  return function configureServer(server) {
    state.setLogger(server.config.logger);
    state.server = server;
    server.httpServer?.on('close', () => {
      clearTemplateRegistry();
      clearStyleRegistry();
      clearImportRegistry();
      clearMetadataRegistry();
      clearDependencyRegistry();
      clearTransformRegistry();
      clearComponentMembersCache();
      state.typeCheckQueue?.cancel();
      state.typeCheckQueue = undefined;
      disposeLanguageService();
      // Vite restarting (a change of `.env` or of its configuration) configures the next server, with these same
      // plugins, before it closes this one: the logger, the server and the mark that one set are its own. Reset, the
      // hot updates of the next server found no server to reload the page with
      if (state.server === server) {
        state.setLogger(undefined);
        state.server = undefined;
        delete (globalThis as Record<symbol, unknown>)[DEV_SERVER];
      }
    });

    if (state.devtools) {
      server.middlewares.use(createPanelMiddleware(server));
    }

    const { ssr, i18nRuntime, libraries } = state;
    const catalogs = i18nRuntime ?? state.i18nLocale;
    if (catalogs) {
      const stopFollowing = followCatalogs(state, catalogs);
      server.httpServer?.on('close', stopFollowing);
    }

    if (libraries) {
      server.watcher.add(libraries.map(({ entry }) => dirname(entry)));
    }

    const bases = i18nRuntime?.bases;
    return ssr || bases
      ? () => {
        if (bases) {
          server.middlewares.use(createLocaleMiddleware({ ...i18nRuntime!, bases }));
        }

        if (ssr) {
          const devOrigin = createDevOrigin(server);
          server.middlewares.use((request, response, next) => renderPage(server, ssr.entry, devOrigin, i18nRuntime, request, response, next));
        }
      }
      : undefined;
  };
}

/**
 * Renders a page on the server, as the server of the application does in production: the `index.html` of the root of
 * Vite, transformed by the plugins, with the HTML `render(url)` of the entry returns in place of `<!--xd-ssr-->` and
 * its title in place of the one of the template, answered with its status (a `RenderedPage` of `@xaendar/common`, or the
 * HTML alone, answered 200), followed by the parts it streams, if any; a redirect (a 3xx status with a `location`) is answered with its `Location` and no body. `url`
 * being the path of the request with its query string, which keeps the origin of any base it is resolved against (see
 * `toSameOriginPath` of `@xaendar/common`). The entry is loaded through the server module graph of Vite, so that it and
 * the components it renders follow the changes of their files. A request accepting anything is given the page too, as the
 * server in production does (a `HEAD`, `curl`, the tool of the tests waiting for the server), unless its `Sec-Fetch-Mode`
 * tells it is no navigation. Any other one is left to the next middleware, and so is one a page sends
 * ({@link PAGE_REQUEST}), which its page would send again, endlessly, and an error, once its stack trace points to the
 * sources: an entry not exporting `render` is one.
 *
 * The entry is evaluated again once one of its modules changes, while the others keep their state: the mark
 * {@link DEV_SERVER} tells it to the packages keeping one an entry sets once, as `provideRoot` of `@xaendar/di` does. It
 * holds the origin `devOrigin` gives, which `@xaendar/http` sends the requests of the page to: never the one the `Host`
 * header of the request names, which anyone reaching the dev server writes.
 *
 * In an application holding every locale, `render` is given the locale of the page and the path it is served from too (see
 * `chooseRequestLocale`), and the answer varies with the headers the locale is read from.
 *
 * @param server - The dev server.
 * @param entry - The module rendering a page, absolute or relative to the root of Vite.
 * @param devOrigin - Gives the origin of the requests of the page to its site (see `createDevOrigin`).
 * @param runtime - The locales of an application holding them all.
 * @param request - The request.
 * @param response - The response.
 * @param next - Hands the request, or an error, to the next middleware.
 */
async function renderPage(server: ViteDevServer, entry: string, devOrigin: () => Promise<string | undefined>, runtime: I18nRuntimeState | undefined, request: Connect.IncomingMessage, response: ServerResponse, next: Connect.NextFunction): Promise<void> {
  // A script or an image that is missing and the `fetch` of a page accept anything too, but are no page
  const { accept, 'sec-fetch-mode': fetchMode } = request.headers;
  if (!isPageRequest(request) || request.headers[PAGE_REQUEST] !== undefined || (fetchMode && fetchMode !== 'navigate' && !accept?.includes('text/html'))) {
    next();
    return;
  }

  let pageRequest: Request | undefined;
  try {
    (globalThis as Record<symbol, unknown>)[DEV_SERVER] = await devOrigin() ?? true;
    const url = toSameOriginPath(request.originalUrl ?? request.url!);
    const html = await readFile(resolvePosixPath(server.config.root, 'index.html'), 'utf-8');
    // Whatever its path, the page is the one of the root: Vite then makes its relative URLs (`./main.ts`) ones of the root
    const template = await server.transformIndexHtml('/index.html', html, url);
    const render: ((url: string, request?: Request, options?: { readonly locale: string, readonly base?: string }) => Promise<string | RenderedPage>) | undefined = (await server.ssrLoadModule(resolvePosixPath(server.config.root, entry))).render;
    if (!render) {
      throw new Error(`${entry} does not export render(url): export the function rendering a page on the server`);
    }

    pageRequest = toPageRequest(url, request.headers, (request.socket as { readonly encrypted?: boolean }).encrypted === true);
    const page = toRenderedPage(await (runtime ? render(url, pageRequest, chooseRequestLocale(runtime, url, request.headers)) : render(url, pageRequest)));
    if (runtime && !runtime.bases) {
      response.setHeader('Vary', 'Cookie, Accept-Language');
    }

    for (const [name, value] of Object.entries(page.headers ?? {})) {
      response.setHeader(name, value);
    }

    if (isRedirectPage(page)) {
      response.statusCode = page.status!;
      response.setHeader('Location', page.location);
      response.end();
      return;
    }

    response.statusCode = page.status ?? 200;
    response.setHeader('Content-Type', 'text/html');
    if (!page.stream) {
      response.end(fillPageTemplate(template, SSR_OUTLET, page));
      return;
    }

    // The parts of the page follow it as they are ready. The browser leaving ends the rendering, and is no error of the page
    pipeline(Readable.fromWeb(streamPageTemplate(template, SSR_OUTLET, page) as NodeReadableStream), response).catch(() => undefined);
  } catch (error) {
    if (error instanceof Error) {
      server.ssrFixStacktrace(error);
    }

    // The session an API renewed before the page failed: the browser would send the one before it again
    const cookies = pageRequest && _readFailedPageCookies(pageRequest);
    if (cookies) {
      response.setHeader('Set-Cookie', cookies);
    }

    next(error);
  }
}
