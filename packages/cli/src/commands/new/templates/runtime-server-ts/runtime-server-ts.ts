import { SSR_OUTLET } from '../../../../utils/xaendar-config/xaendar-config.utils';

/**
 * Generates the content of the server of the application in production, `server.ts`, of a project speaking every language in one
 * build (`xd new --i18n runtime`): one process, one entry and the files of one build answer them all, each page rendered in the
 * language of its request, so that pages in two languages are rendered at once.
 *
 * It serves as the server of a project without `i18n` does (see `serverTs`: the pages `xd prerender` wrote, with their
 * status and headers; the files of the build; any other page rendered by the entry built for the server, which a redirect,
 * a failure or a path of a file the build lacks answer as there), once the language of the page is known, as `dist/i18n.json`
 * says:
 *
 * - `"url": "prefix"`: the one its path is below (`/it/about`), whose template is `dist/server/it/index.html`. The root, `/`, is
 *   answered with a redirect (302, `Vary: Accept-Language`) to the language the visitor prefers (`negotiateLocale` of
 *   `@xaendar/common`), `/it` with one to `/it/` (308), and any other path naming no file of the build with a 404.
 * - `"url": "none"`: the one of the `locale` cookie, which the root component writes, else the one the visitor prefers, on
 *   every URL and with no redirect; the pages say so to the caches (`Vary: Cookie, Accept-Language`). Only the pages of the source
 *   language are prerendered: the ones in another are rendered.
 *
 * `render(url, request, { locale, base })` of the entry gives the page, whose language is written on the `<html>`.
 *
 * @param componentName - The root component name derived from the project name (e.g. `my-app-root`).
 * @returns The formatted TypeScript source string.
 */
export function runtimeServerTs(componentName: string): string {
  return `import { fillPageTemplate, getTextDirection, isRedirectPage, matchLocale, negotiateLocale, type RenderedPage, streamPageTemplate, toPageRequest, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

/**
 * The folder of the build of the browser, whose files every language shares.
 */
const CLIENT_DIR = resolve(import.meta.dirname, 'dist/client');

/**
 * The folder of the build of the server: the entry, the templates of the pages and the list of the ones \`xd prerender\` wrote.
 */
const SERVER_DIR = resolve(import.meta.dirname, 'dist/server');

/**
 * The URL of the entry built for the server: imported through a value rather than a path TypeScript resolves, since it
 * exists only once the project is built.
 */
const SERVER_ENTRY = new URL('./dist/server/entry-server.js', import.meta.url).href;

/**
 * The page the browser renders when the server fails to render it.
 */
const FALLBACK = '<${componentName}></${componentName}>';

/**
 * The cookie remembering the language the user chose, read when the URLs do not tell the one of a page.
 */
const LOCALE_COOKIE = /(?:^|;)\\s*locale=([^;\\s]+)/;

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
 * What \`xd build\` writes into \`dist/i18n.json\`: the languages, the source one, the path they are served below, and whether
 * the URL of a page tells its language (\`prefix\`, \`/it/about\`) or every language has the same ones (\`none\`).
 */
type LocaleManifest = { sourceLocale: string, locales: string[], base: string, url: 'prefix' | 'none' };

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

const manifest: LocaleManifest = JSON.parse(await readFile(resolve(import.meta.dirname, 'dist/i18n.json'), 'utf-8'));
const { sourceLocale, locales } = manifest;
const base = manifest.base.endsWith('/') ? manifest.base : \`\${manifest.base}/\`;
const prefixed = manifest.url === 'prefix';

// The template of the pages of each language, or the one they share, which xd build copies from the build of the browser
const folders = prefixed ? locales : [''];
const templates = new Map<string, Buffer>();
for (const folder of folders) {
  templates.set(folder, await readFile(join(SERVER_DIR, folder, 'index.html')));
}

const { pages = {}, hidden = [] }: PrerenderManifest = JSON.parse(
  await readFile(join(SERVER_DIR, 'prerendered.json'), 'utf-8').catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? '{}' : Promise.reject(error))
);
const prerendered = new Map(Object.entries(pages));
// The files of the build never served by their name: the templates, or the pages xd prerender wrote in their place, and its others
const hiddenFiles = new Set([...folders.map(folder => join(folder, 'index.html')), ...Object.values(pages).map(page => page.file), ...hidden].map(file => fileKey(join(CLIENT_DIR, file))));

const render: ((url: string, request: Request, options: { locale: string, base?: string }) => Promise<string | RenderedPage>) | undefined = (await import(SERVER_ENTRY)).render;
if (!render) {
  throw new Error('dist/server/entry-server.js does not export render(url, request, options): export the function rendering a page on the server from src/entry-server.ts');
}

const port = Number(process.env.PORT ?? 3000);

/**
 * Finds the language of a page: the one its path is below, or else the one the user chose, which a cookie remembers, or
 * the one of the browser (\`Accept-Language\`).
 *
 * @param pathname - The path of the request.
 * @param headers - Its headers.
 * @returns The language, \`undefined\` for a path below none.
 */
function findLocale(pathname: string, headers: IncomingHttpHeaders): string | undefined {
  if (prefixed) {
    return locales.find(locale => pathname.startsWith(\`\${base}\${locale}/\`));
  }

  const chosen = LOCALE_COOKIE.exec(headers.cookie ?? '')?.[1];
  return (chosen && matchLocale(chosen, locales)) || negotiateLocale(headers['accept-language'], locales, sourceLocale);
}

/**
 * Reads the file of the build of the browser a path names, never one outside of the build: one its path reaches going
 * up (an encoded ..%2F), or on another root.
 *
 * @param pathname - The path of the request, still encoded.
 * @returns The content of the file, \`undefined\` when the path names none, a folder, a template of the pages or a file
 * \`xd prerender\` wrote.
 */
async function readBuildFile(pathname: string): Promise<Buffer | undefined> {
  if (!pathname.startsWith(base)) {
    return undefined;
  }

  try {
    const path = normalize(join(CLIENT_DIR, decodeURIComponent(pathname.slice(base.length))));
    if (hiddenFiles.has(fileKey(path)) || !isInBuild(path)) {
      return undefined;
    }

    const content = await readFile(path);
    // A template under another name: its content tells it on any file system
    return templates.values().some(template => content.equals(template)) ? undefined : content;
  } catch {
    // A path that cannot be decoded, a missing file or a folder
    return undefined;
  }
}

/**
 * Reads the file of a page \`xd prerender\` wrote, never one outside of the build, as \`prerendered.json\` names it.
 *
 * @param file - The file, relative to the build of the browser.
 * @returns The HTML of the page, \`undefined\` when the file cannot be read: the page is rendered then.
 */
async function readPrerendered(file: string): Promise<string | undefined> {
  const path = join(CLIENT_DIR, file);
  return isInBuild(path) ? readFile(path, 'utf-8').catch(() => undefined) : undefined;
}

/**
 * Tells whether a path is inside the build of the browser: not one reached going up, nor on another root.
 *
 * @param path - The absolute path.
 * @returns \`true\` when the path is inside the build.
 */
function isInBuild(path: string): boolean {
  const inside = relative(CLIENT_DIR, path);
  return inside !== '..' && !inside.startsWith(\`..\${sep}\`) && !isAbsolute(inside);
}

/**
 * Gives the key of a file of the build the server compares, as a file system ignoring the case or the normalization of
 * a name (macOS, Windows) reads it: \`/IT/INDEX.HTML\`, or a name decomposed in NFD, reads the file of a page
 * \`xd prerender\` wrote.
 *
 * @param path - The absolute path of the file.
 * @returns The key.
 */
function fileKey(path: string): string {
  return path.normalize('NFC').toLowerCase();
}

/**
 * Answers a page, with the headers its routes give: a redirect with its status and its \`Location\`, any other page with
 * its status, 200 by default, its HTML in place of \`${SSR_OUTLET}\` and its title and its language in place of the ones of the
 * template, or the document \`xd prerender\` wrote. The parts of a page \`renderToStream\` renders follow it.
 *
 * @param response - The response.
 * @param locale - The language of the page.
 * @param page - The page.
 * @param document - The document of a page \`xd prerender\` wrote, sent as it is.
 */
function sendPage(response: ServerResponse, locale: string, page: RenderedPage, document?: string): void {
  // The language of a page the URL does not tell depends on both headers: a cache keeps one page for each
  const vary = prefixed ? undefined : { Vary: 'Cookie, Accept-Language' };
  if (isRedirectPage(page)) {
    response.writeHead(page.status!, { ...headersBut(page, 'location'), ...vary, Location: page.location }).end();
    return;
  }

  response.writeHead(page.status ?? 200, { ...headersBut(page, 'content-type'), ...vary, 'Content-Type': 'text/html; charset=utf-8' });
  const template = templates.get(prefixed ? locale : '')!.toString('utf-8');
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
 * Gives the page answered when one cannot be: the root component without content, in the language asked for.
 *
 * @param locale - The language of the page.
 * @returns The page, a 500.
 */
function fallbackPage(locale: string): RenderedPage {
  return { html: FALLBACK, status: 500, lang: locale, dir: getTextDirection(locale) };
}

/**
 * Answers a page (see {@link sendPage}), and the root component without content with a 500 when Node refuses its
 * status or a header: a status out of range, a \`Location\` holding a line break, a header \`prerendered.json\` holds.
 * Thrown out of the handler of a request, such an error would be an unhandled rejection, ending the server for every
 * request.
 *
 * @param response - The response.
 * @param locale - The language of the page.
 * @param page - The page.
 * @param document - The document of a page \`xd prerender\` wrote, sent as it is.
 */
function answerPage(response: ServerResponse, locale: string, page: RenderedPage, document?: string): void {
  try {
    sendPage(response, locale, page, document);
  } catch (error) {
    console.error(error);
    if (response.headersSent) {
      response.destroy();
      return;
    }

    // The status refused left its reason phrase on the response, and the headers before the refused one, which the 500 would be sent with
    response.statusMessage = '';
    response.getHeaderNames().forEach(name => response.removeHeader(name));
    sendPage(response, locale, fallbackPage(locale));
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
  if (prefixed && pathname === base) {
    // The root of the application: the language the visitor prefers, which the answer depends on
    const preferred = negotiateLocale(request.headers['accept-language'], locales, sourceLocale);
    response.writeHead(302, { Location: \`\${base}\${preferred}/\${search}\`, Vary: 'Accept-Language' }).end();
    return;
  }

  if (prefixed && locales.some(tag => pathname === \`\${base}\${tag}\`)) {
    response.writeHead(308, { Location: \`\${pathname}/\${search}\` }).end();
    return;
  }

  // A page xd prerender wrote, at the exact path and query string of its route: in the source language when the URLs do not
  // tell it, the others being rendered
  const locale = findLocale(pathname, request.headers);
  const written = locale && (prefixed || locale === sourceLocale) ? prerendered.get(url) : undefined;
  if (written) {
    const document = await readPrerendered(written.file);
    if (document !== undefined) {
      answerPage(response, locale!, { html: '', status: written.status, headers: written.headers }, document);
      return;
    }
  }

  const extension = extname(pathname);
  const content = await readBuildFile(pathname);
  if (content) {
    response.writeHead(200, { 'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream' });
    response.end(content);
    return;
  }

  if (!locale || (extension !== '.html' && Object.hasOwn(CONTENT_TYPES, extension))) {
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
    page = toRenderedPage(await render(url, toPageRequest(url, request.headers, undefined, left.signal), prefixed ? { locale, base: \`\${base}\${locale}/\` } : { locale }));
  } catch (error) {
    if (left.signal.aborted) {
      return;
    }

    console.error(error);
    page = fallbackPage(locale);
  }

  answerPage(response, locale, page);
  // Closes a connection nothing crosses for a minute, or two while a page is left to send: a visitor never reading it would have the server hold it for good
}).setTimeout(60_000).listen(port, () => console.log(\`Listening on http://localhost:\${port}\`));
`;
}
