import { fillPageTemplate, isRedirectPage, type RenderedPage, toPageRequest, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { clearComponentMembersCache } from '@xaendar/compiler';
import { disposeLanguageService } from '@xaendar/language-core';
import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import type { Connect, HookHandler, Plugin, ViteDevServer } from 'vite';
import { DEV_SERVER } from '../../costants/dev-server';
import { SSR_OUTLET } from '../../costants/ssr-outlet';
import { clearDependencyRegistry } from '../../registry/dependency-registry/dependency-registry';
import { clearImportRegistry } from '../../registry/import-registry/import-registry';
import { clearMetadataRegistry } from '../../registry/metadata-registry/metadata-registry';
import { clearStyleRegistry } from '../../registry/style-registry/style-registry';
import { clearTemplateRegistry } from '../../registry/template-registry/template-registry';
import { clearTransformRegistry } from '../../registry/transform-registry/transform-registry';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { resolvePosixPath } from '../../utils/path/path.utils';

/**
 * Vite plugin `configureServer` hook: captures the dev server and its logger and, once the
 * HTTP server closes, clears every registry, the signal members cache and the
 * language service so a fresh dev server run starts from a clean state.
 *
 * When the plugin renders on the server, it adds the middleware rendering each page (see {@link renderPage}), after
 * the ones of Vite, so that it only receives the requests no other middleware serves.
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

    const ssr = state.ssr;
    return ssr 
      ? () => server.middlewares.use((request, response, next) => renderPage(server, ssr.entry, request, response, next)) 
      : undefined;
  };
}

/**
 * Renders a page on the server, as the server of the application does in production: the `index.html` of the root of
 * Vite, transformed by the plugins, with the HTML `render(url)` of the entry returns in place of `<!--xd-ssr-->` and
 * its title in place of the one of the template, answered with its status (a `RenderedPage` of `@xaendar/common`, or the
 * HTML alone, answered 200); a redirect (a 3xx status with a `location`) is answered with its `Location` and no body. `url`
 * being the path of the request with its query string, which keeps the origin of any base it is resolved against (see
 * `toSameOriginPath` of `@xaendar/common`). The entry is loaded through the server module graph of Vite, so that it and
 * the components it renders follow the changes of their files. A request not asking for HTML is left to the next
 * middleware, and so is an error, once its stack trace points to the sources: an entry not exporting `render` is one.
 *
 * The entry is evaluated again once one of its modules changes, while the others keep their state: the mark
 * {@link DEV_SERVER} tells it to the packages keeping one an entry sets once, as `provideRoot` of `@xaendar/di` does.
 *
 * @param server - The dev server.
 * @param entry - The module rendering a page, absolute or relative to the root of Vite.
 * @param request - The request.
 * @param response - The response.
 * @param next - Hands the request, or an error, to the next middleware.
 */
async function renderPage(server: ViteDevServer, entry: string, request: Connect.IncomingMessage, response: ServerResponse, next: Connect.NextFunction): Promise<void> {
  if (request.method !== 'GET' || !request.headers.accept?.includes('text/html')) {
    next();
    return;
  }

  try {
    (globalThis as Record<symbol, unknown>)[DEV_SERVER] = true;
    const url = toSameOriginPath(request.originalUrl ?? request.url!);
    const template = await server.transformIndexHtml(url, await readFile(resolvePosixPath(server.config.root, 'index.html'), 'utf-8'));
    const render: ((url: string, request?: Request) => Promise<string | RenderedPage>) | undefined = (await server.ssrLoadModule(resolvePosixPath(server.config.root, entry))).render;
    if (!render) {
      throw new Error(`${entry} does not export render(url): export the function rendering a page on the server`);
    }

    const page = toRenderedPage(await render(url, toPageRequest(url, request.headers, (request.socket as { readonly encrypted?: boolean }).encrypted === true)));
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
    response.end(fillPageTemplate(template, SSR_OUTLET, page));
  } catch (error) {
    if (error instanceof Error) {
      server.ssrFixStacktrace(error);
    }
    next(error);
  }
}
