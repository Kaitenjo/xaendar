import { SSR_OUTLET } from '../../../../utils/xaendar-config/xaendar-config.utils';

/**
 * Generates the content of the server of the application in production, `server.ts`, of a project with an `i18n` section
 * in its `xaendar.json`: `xd build` writes each language into `dist/<locale>/client` and `dist/<locale>/server`, below the
 * path `dist/i18n.json` names with its languages, and this server answers each one under its own prefix (`/it/…`).
 *
 * It serves as the server of a project without `i18n` does (see `serverTs`: the pages `xd prerender` wrote, with their
 * status and headers; the files of the build; any other page rendered by the entry built for the server, which a redirect,
 * a failure or a path of a file the build lacks answer as there), once for each language, with the files, the template of the pages, the
 * prerendered pages and the entry of that language, looked for when its first request comes and kept. Nothing is shared
 * between two languages: each entry runs in a worker thread of its own, since two builds of the application define the
 * same custom elements and one process holds one registry of them (the server DOM), and each is built with its own
 * messages, its base and its language, which the rendering writes into the `<html>`. The worker answers `render(url)` for
 * the request the server forwards, whose `Request` it makes there (`toPageRequest`).
 *
 * The root of the application, `/`, is answered with a redirect (302, `Vary: Accept-Language`) to the language the visitor
 * prefers among the ones built (`negotiateLocale` of `@xaendar/common`: the `Accept-Language` header read by quality, the
 * language of a region falling to the one of the same language, the source language otherwise); `/it` is redirected to
 * `/it/` (308), and any path that is neither of a language nor the root is a 404.
 *
 * @param componentName - The root component name derived from the project name (e.g. `my-app-root`).
 * @returns The formatted TypeScript source string.
 */
export function i18nServerTs(componentName: string): string {
  return `import { fillPageTemplate, isRedirectPage, negotiateLocale, type RenderedPage, streamPageTemplate, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

/**
 * The folder of the builds, which \`xd build\` fills with a folder for each language: \`dist/<locale>/client\` holds the files
 * of its browser build, \`dist/<locale>/server\` its entry, its template and its pages \`xd prerender\` wrote.
 */
const DIST = resolve(import.meta.dirname, 'dist');

/**
 * The page the browser renders when the server fails to render it.
 */
const FALLBACK = '<${componentName}></${componentName}>';

/**
 * The content type of the files of the build, by extension: a path ending with one of them, \`.html\` aside, names a
 * file, missing when the build holds none, rather than a page.
 */
const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

/**
 * The code each worker runs: it loads the entry built for its language, then renders the pages the server forwards.
 */
const WORKER = \`
const { parentPort, workerData } = require('node:worker_threads');
// A rejection nothing handles would stop the worker, and every page it renders
process.on('unhandledRejection', error => console.error(error));
const running = new Map();
const ready = Promise.all([import(workerData.common), import(workerData.entry)]).then(([{ toPageRequest }, { render }]) => {
  if (!render) {
    throw new Error(workerData.name + ' does not export render(url): export the function rendering a page on the server from src/entry-server.ts');
  }

  return (url, headers, signal) => render(url, toPageRequest(url, headers, undefined, signal));
});
ready.catch(() => undefined);
parentPort.on('message', async ({ id, url, headers }) => {
  if (!url) {
    // The visitor of the page left
    running.get(id)?.abort();
    return;
  }

  const left = new AbortController();
  running.set(id, left);
  try {
    const page = await (await ready)(url, headers, left.signal);
    // The parts following a page go through a stream the server reads
    parentPort.postMessage({ id, page }, page.stream ? [page.stream] : []);
  } catch (error) {
    parentPort.postMessage({ id, error: error instanceof Error ? error.stack ?? error.message : String(error) });
  } finally {
    running.delete(id);
  }
});
\`;

/**
 * What \`xd build\` writes into \`dist/i18n.json\`: the languages, the source one, and the path they are served below.
 */
type LocaleManifest = { sourceLocale: string, locales: string[], base: string };

/**
 * A page \`xd prerender\` wrote: its file in the build of the browser, with \`/\` separators, the status it answered
 * when not 200, and its headers but \`Set-Cookie\`.
 */
type PrerenderedPage = { file: string, status?: number, headers?: Record<string, string | string[]> };

/**
 * What \`xd prerender\` writes into \`prerendered.json\`: the pages answering 2xx by URL, the prefix of the language and the
 * query string included, and the other files it wrote (the redirect pages, the pages answering an error, each \`404.html\`),
 * never served.
 */
type PrerenderManifest = { pages?: Record<string, PrerenderedPage>, hidden?: string[] };

/**
 * What the server keeps of a language once its first request came.
 */
type Site = {
  /**
   * The path the language is served from, with its slashes: \`/it/\`.
   */
  prefix: string,
  /**
   * The folder of the build of its browser.
   */
  clientDir: string,
  /**
   * Its \`index.html\`, never served by its name: the page of its root \`xd prerender\` wrote.
   */
  clientIndex: string,
  /**
   * The template of its pages and its content.
   */
  template: string,
  templateFile: Buffer,
  /**
   * Its pages \`xd prerender\` wrote, by URL, and the files of the build the server never serves.
   */
  prerendered: Map<string, PrerenderedPage>,
  prerenderedFiles: Set<string>,
  /**
   * Renders a page in the worker of its entry.
   */
  render: (url: string, headers: IncomingHttpHeaders, left: AbortSignal) => Promise<string | RenderedPage>
};

const manifest: LocaleManifest = JSON.parse(await readFile(join(DIST, 'i18n.json'), 'utf-8'));
const locales = new Set(manifest.locales);
const base = manifest.base.endsWith('/') ? manifest.base : \`\${manifest.base}/\`;
const sites = new Map<string, Promise<Site>>();
const port = Number(process.env.PORT ?? 3000);

/**
 * Starts the worker rendering the pages of an entry, once its first page is asked for, and again after it stopped.
 *
 * @param entry - The absolute path of the entry built for the server.
 * @param name - What the entry is called in the messages of the worker.
 * @returns The function rendering the page of a URL for the headers of the request, until its signal aborts.
 */
function createRenderer(entry: string, name: string): Site['render'] {
  let worker: Worker | undefined;
  let last = 0;
  const pending = new Map<number, PromiseWithResolvers<string | RenderedPage>>();
  const fail = (stopped: Worker, error: Error): void => {
    if (worker === stopped) {
      worker = undefined;
    }

    for (const waiting of pending.values()) {
      waiting.reject(error);
    }

    pending.clear();
  };

  return (url, headers, left) => {
    if (!worker) {
      const started = new Worker(WORKER, { eval: true, workerData: { common: import.meta.resolve('@xaendar/common'), entry: pathToFileURL(entry).href, name } });
      started.on('message', ({ id, page, error }: { id: number, page?: string | RenderedPage, error?: string }) => {
        const waiting = pending.get(id);
        pending.delete(id);
        error === undefined ? waiting?.resolve(page!) : waiting?.reject(new Error(error));
      });
      started.on('error', error => fail(started, error instanceof Error ? error : new Error(String(error))));
      started.on('exit', () => fail(started, new Error(\`The worker rendering \${name} stopped\`)));
      worker = started;
    }

    const waiting = Promise.withResolvers<string | RenderedPage>();
    pending.set(++last, waiting);
    const id = last;
    const rendering = worker;
    rendering.postMessage({ id, url, headers });
    left.addEventListener('abort', () => pending.has(id) && rendering.postMessage({ id }), { once: true });
    return waiting.promise;
  };
}

/**
 * Looks for what a language needs when its first request comes: the template of its pages (the \`index.html\` of its build
 * of the server, else the one of its browser build, a build of Vite alone or of an older CLI), its pages \`xd prerender\`
 * wrote (none when the file is missing), and the worker rendering the others.
 *
 * @param locale - The language.
 * @returns What the server keeps of it.
 */
async function createSite(locale: string): Promise<Site> {
  const clientDir = join(DIST, locale, 'client');
  const serverDir = join(DIST, locale, 'server');
  const clientIndex = join(clientDir, 'index.html');
  const templateFile = await readFile(join(serverDir, 'index.html')).catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? readFile(clientIndex) : Promise.reject(error));
  const { pages = {}, hidden = [] }: PrerenderManifest = JSON.parse(
    await readFile(join(serverDir, 'prerendered.json'), 'utf-8').catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? '{}' : Promise.reject(error))
  );
  return {
    prefix: \`\${base}\${locale}/\`,
    clientDir,
    clientIndex,
    template: templateFile.toString('utf-8'),
    templateFile,
    prerendered: new Map(Object.entries(pages)),
    prerenderedFiles: new Set([...Object.values(pages).map(page => page.file), ...hidden].map(file => fileKey(join(clientDir, file)))),
    render: createRenderer(join(serverDir, 'entry-server.js'), \`dist/\${locale}/server/entry-server.js\`)
  };
}

/**
 * Gives what the server keeps of a language, looked for once: a failure (a language not built) is not kept, the next
 * request looks again.
 *
 * @param locale - The language.
 * @returns What the server keeps of it.
 */
function getSite(locale: string): Promise<Site> {
  let site = sites.get(locale);
  if (!site) {
    site = createSite(locale);
    sites.set(locale, site);
    site.catch(() => sites.delete(locale));
  }

  return site;
}

/**
 * Reads the file of the build of the browser of a language a path names, never one outside of the build: one its path
 * reaches going up (an encoded ..%2F), or on another root.
 *
 * @param site - The language.
 * @param pathname - The path of the request, still encoded, below the prefix of the language.
 * @returns The content of the file, \`undefined\` when the path names none, a folder, the template of the pages or a file
 * \`xd prerender\` wrote.
 */
async function readBuildFile(site: Site, pathname: string): Promise<Buffer | undefined> {
  try {
    const path = normalize(join(site.clientDir, decodeURIComponent(pathname)));
    if (path === site.clientIndex || site.prerenderedFiles.has(fileKey(path)) || !isInBuild(site, path)) {
      return undefined;
    }

    const content = await readFile(path);
    // The template under another name: its content tells it on any file system
    return content.equals(site.templateFile) ? undefined : content;
  } catch {
    // A path that cannot be decoded, a missing file or a folder
    return undefined;
  }
}

/**
 * Reads the file of a page \`xd prerender\` wrote, never one outside of the build, as \`prerendered.json\` names it.
 *
 * @param site - The language.
 * @param file - The file, relative to the build of the browser.
 * @returns The HTML of the page, \`undefined\` when the file cannot be read: the page is rendered then.
 */
async function readPrerendered(site: Site, file: string): Promise<string | undefined> {
  const path = join(site.clientDir, file);
  return isInBuild(site, path) ? readFile(path, 'utf-8').catch(() => undefined) : undefined;
}

/**
 * Tells whether a path is inside the build of the browser of a language: not one reached going up, nor on another root.
 *
 * @param site - The language.
 * @param path - The absolute path.
 * @returns \`true\` when the path is inside the build.
 */
function isInBuild(site: Site, path: string): boolean {
  const inside = relative(site.clientDir, path);
  return inside !== '..' && !inside.startsWith(\`..\${sep}\`) && !isAbsolute(inside);
}

/**
 * Gives the key of a file of the build the server compares, as a file system ignoring the case or the normalization of
 * a name (macOS, Windows) reads it: \`/ABOUT/INDEX.HTML\`, or a name decomposed in NFD, reads the file of a page
 * \`xd prerender\` wrote.
 *
 * @param path - The absolute path of the file.
 * @returns The key.
 */
function fileKey(path: string): string {
  return path.normalize('NFC').toLowerCase();
}

/**
 * Answers a page, with the headers its routes give: a redirect with its status and its \`Location\`, any other page with its status, 200 by default, its
 * HTML in place of \`${SSR_OUTLET}\` and its title in place of the one of the template, or the document \`xd prerender\` wrote.
 * The parts of a page \`renderToStream\` renders follow it.
 *
 * @param response - The response.
 * @param template - The template of the pages of the language.
 * @param page - The page.
 * @param document - The document of a page \`xd prerender\` wrote, sent as it is.
 */
function sendPage(response: ServerResponse, template: string, page: RenderedPage, document?: string): void {
  if (isRedirectPage(page)) {
    response.writeHead(page.status!, { ...headersBut(page, 'location'), Location: page.location }).end();
    return;
  }

  response.writeHead(page.status ?? 200, { ...headersBut(page, 'content-type'), 'Content-Type': 'text/html; charset=utf-8' });
  if (document !== undefined || !page.stream) {
    response.end(document ?? fillPageTemplate(template, '${SSR_OUTLET}', page));
    return;
  }

  // The parts of the page follow it as they are ready. A visitor leaving ends the rendering, and is no error of the server
  pipeline(Readable.fromWeb(streamPageTemplate(template, '${SSR_OUTLET}', page) as NodeReadableStream), response).catch(() => undefined);
}

/**
 * Gives the headers of a page without the one the server writes itself, whatever its case: a route or a guard naming
 * it too (\`content-type\`, \`location\`) would have Node send it twice.
 *
 * @param page - The page.
 * @param own - The name of the header the server writes, in lower case.
 * @returns The other headers.
 */
function headersBut(page: RenderedPage, own: string): Record<string, string | string[]> {
  return Object.fromEntries(Object.entries(page.headers ?? {}).filter(([name]) => name.toLowerCase() !== own));
}

/**
 * Answers a page (see {@link sendPage}), and the root component without content with a 500 when Node refuses its
 * status or a header: a status out of range, a \`Location\` holding a line break, a header \`prerendered.json\` holds.
 * Thrown out of the handler of a request, such an error would be an unhandled rejection, ending the server for every
 * request.
 *
 * @param response - The response.
 * @param template - The template of the pages of the language.
 * @param page - The page.
 * @param document - The document of a page \`xd prerender\` wrote, sent as it is.
 */
function answerPage(response: ServerResponse, template: string, page: RenderedPage, document?: string): void {
  try {
    sendPage(response, template, page, document);
  } catch (error) {
    console.error(error);
    if (response.headersSent) {
      response.destroy();
      return;
    }

    // The status refused left its reason phrase on the response, and the headers before the refused one, which the 500 would be sent with
    response.statusMessage = '';
    response.getHeaderNames().forEach(name => response.removeHeader(name));
    sendPage(response, template, { html: FALLBACK, status: 500 });
  }
}

/**
 * Reports a rejection nothing handles, such as the one of a promise a component forgets, where Node would end the process:
 * the page of one visitor never stops the server for the others.
 */
process.on('unhandledRejection', error => console.error(error));

createServer(async (request, response) => {
  // The browser reads a file as the type the server gives it, never as a script it looks like
  response.setHeader('X-Content-Type-Options', 'nosniff');
  // The path with its query string, on the origin of any base it is resolved against
  const url = toSameOriginPath(request.url ?? '/');
  const { pathname, search } = new URL(url, 'http://localhost');
  if (pathname === base) {
    // The root of the application: the language the visitor prefers, which the answer depends on
    const locale = negotiateLocale(request.headers['accept-language'], manifest.locales, manifest.sourceLocale);
    response.writeHead(302, { Location: \`\${base}\${locale}/\${search}\`, Vary: 'Accept-Language' }).end();
    return;
  }

  const locale = pathname.startsWith(base) ? pathname.slice(base.length).split('/', 1)[0] ?? '' : '';
  if (!locales.has(locale)) {
    response.writeHead(404).end();
    return;
  }

  if (pathname === \`\${base}\${locale}\`) {
    response.writeHead(308, { Location: \`\${base}\${locale}/\${search}\` }).end();
    return;
  }

  let site: Site;
  try {
    site = await getSite(locale);
  } catch (error) {
    console.error(error);
    response.writeHead(500).end();
    return;
  }

  // A page xd prerender wrote, at the exact path and query string of its route
  const written = site.prerendered.get(url);
  if (written) {
    const document = await readPrerendered(site, written.file);
    if (document !== undefined) {
      answerPage(response, site.template, { html: '', status: written.status, headers: written.headers }, document);
      return;
    }
  }

  // The files of the build are read below the prefix of the language
  const inLanguage = pathname.slice(site.prefix.length - 1);
  const extension = extname(pathname);
  const content = await readBuildFile(site, inLanguage);
  if (content) {
    response.writeHead(200, { 'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream' });
    response.end(content);
    return;
  }

  if (extension !== '.html' && Object.hasOwn(CONTENT_TYPES, extension)) {
    response.writeHead(404).end();
    return;
  }

  // A visitor who left while the files were read: their response tells it no more
  if (response.destroyed) {
    return;
  }

  // The page of this visitor alone, which their cookies may change, unless its route gives another Cache-Control
  response.setHeader('Cache-Control', 'private, no-cache');
  // A visitor leaving aborts the page and its requests
  const left = new AbortController();
  response.once('close', () => left.abort());
  let page: RenderedPage;
  try {
    page = toRenderedPage(await site.render(url, request.headers, left.signal));
  } catch (error) {
    if (left.signal.aborted) {
      return;
    }

    console.error(error);
    page = { html: FALLBACK, status: 500 };
  }

  answerPage(response, site.template, page);
  // Closes a connection nothing crosses for a minute, or two while a page is left to send: a visitor never reading it would have the server hold it for good
}).setTimeout(60_000).listen(port, () => console.log(\`Listening on http://localhost:\${port}\`));
`;
}
