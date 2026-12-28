import { SSR_OUTLET } from '../../../../utils/xaendar-config/xaendar-config.utils';

/**
 * Generates the content of the server of the application in production, `server.ts`, run by `npm run serve` once the
 * project is built: it uses `node:http`, and `toSameOriginPath` and the page helpers of `@xaendar/common`, so the project needs no other
 * dependency.
 *
 * It answers a page `xd prerender` wrote, listed by the `prerendered.json` of the build of the server, with its file,
 * its status and its headers, for a request of its exact path and query string; serves the other files of the build of
 * the browser as they are, but the ones `xd prerender` wrote; and renders every other page with the entry built for the
 * server, in place of `<!--xd-ssr-->` in the template of the pages, the copy of `index.html` `xd build` writes into the
 * build of the server (the `index.html` of the build of the browser when there is none, as in a build of Vite alone),
 * which is never served as it is, whatever the path reading it (`/Index.html` on a file system ignoring the case of a
 * name): a path naming no file of the build is a page, a dot in it included (`/users/john.doe`), but for the extensions
 * of the files of a build (`.js`, `.css`…), which get a 404. A query string, a trailing slash or an encoding the route
 * was not listed with renders the page, and so does a redirect or a page answering an error, whose guards read the
 * request. The entry receives the path of the request with its query string, which keeps the origin of any base it is
 * resolved against: a request for `//evil.com/x` is not a URL of `evil.com`, and a target that cannot be parsed is the
 * root rather than an error stopping the server. The entry gives the HTML of the page, or a `RenderedPage` of
 * `@xaendar/common` (as `renderPage` of `@xaendar/ssr` gives it): the page is answered with its status (200 by default)
 * and its title in place of the one of `index.html`, a redirect with its `Location` and no body. A page the server
 * fails to render gets the root component without content, which the browser renders, with a 500. An entry built
 * without `render` stops the server as it starts: every page would fall back, and the rendering on the server would be
 * off without notice. The entry is imported by its URL, which TypeScript does not resolve: the project type-checks
 * before its first build too.
 *
 * @param componentName - The root component name derived from the project name (e.g. `my-app-root`).
 * @returns The formatted TypeScript source string.
 */
export function serverTs(componentName: string): string {
  return `import { fillPageTemplate, isRedirectPage, type RenderedPage, streamPageTemplate, toPageRequest, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

/**
 * The folder of the build of the browser, whose files are served as they are.
 */
const CLIENT_DIR = resolve(import.meta.dirname, 'dist/client');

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
 * The template of the pages, which \`xd build\` copies from the build of the browser, whose \`index.html\` becomes the page of
 * \`/\` once \`xd prerender\` writes it.
 */
const TEMPLATE = resolve(import.meta.dirname, 'dist/server/index.html');

/**
 * The \`index.html\` of the build of the browser, never served by its name: the template of the pages, or the page of
 * \`/\` \`xd prerender\` wrote, answered at \`/\` alone.
 */
const CLIENT_INDEX = join(CLIENT_DIR, 'index.html');

/**
 * The pages \`xd prerender\` wrote, missing once \`xd build\` runs again: the server then renders every page.
 */
const PRERENDERED = resolve(import.meta.dirname, 'dist/server/prerendered.json');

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
 * A page \`xd prerender\` wrote: its file in the build of the browser, with \`/\` separators, the status it answered
 * when not 200, and its headers but \`Set-Cookie\`.
 */
type PrerenderedPage = { file: string, status?: number, headers?: Record<string, string | string[]> };

/**
 * What \`xd prerender\` writes into \`prerendered.json\`: the pages answering 2xx by route, its query string included, and
 * the other files it wrote (the redirect pages, the pages answering an error, each \`404.html\`), never served.
 */
type PrerenderManifest = { pages?: Record<string, PrerenderedPage>, hidden?: string[] };

// The index.html of a build without the copy (Vite alone, an older CLI), which holds no page prerendered
const templateFile = await readFile(TEMPLATE).catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? readFile(CLIENT_INDEX) : Promise.reject(error));
const template = templateFile.toString('utf-8');
const { pages = {}, hidden = [] }: PrerenderManifest = JSON.parse(
  await readFile(PRERENDERED, 'utf-8').catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? '{}' : Promise.reject(error))
);
const prerendered = new Map(Object.entries(pages));
const prerenderedFiles = new Set([...Object.values(pages).map(page => page.file), ...hidden].map(file => fileKey(join(CLIENT_DIR, file))));
const render: ((url: string, request?: Request) => Promise<string | RenderedPage>) | undefined = (await import(SERVER_ENTRY)).render;
if (!render) {
  throw new Error('dist/server/entry-server.js does not export render(url): export the function rendering a page on the server from src/entry-server.ts');
}

const port = Number(process.env.PORT ?? 3000);

/**
 * Reads the file of the build of the browser a path names, never one outside of the build: one its path reaches going
 * up (an encoded ..%2F), or on another root.
 *
 * @param pathname - The path of the request, still encoded.
 * @returns The content of the file, \`undefined\` when the path names none, a folder, the template of the pages or a file
 * \`xd prerender\` wrote.
 */
async function readBuildFile(pathname: string): Promise<Buffer | undefined> {
  try {
    const path = normalize(join(CLIENT_DIR, decodeURIComponent(pathname)));
    if (path === CLIENT_INDEX || prerenderedFiles.has(fileKey(path)) || !isInBuild(path)) {
      return undefined;
    }

    const content = await readFile(path);
    // The template under another name: its content tells it on any file system
    return content.equals(templateFile) ? undefined : content;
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
 * @param page - The page.
 * @param document - The document of a page \`xd prerender\` wrote, sent as it is.
 */
function sendPage(response: ServerResponse, page: RenderedPage, document?: string): void {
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
 * @param page - The page.
 * @param document - The document of a page \`xd prerender\` wrote, sent as it is.
 */
function answerPage(response: ServerResponse, page: RenderedPage, document?: string): void {
  try {
    sendPage(response, page, document);
  } catch (error) {
    console.error(error);
    if (response.headersSent) {
      response.destroy();
      return;
    }

    // The status refused left its reason phrase on the response, and the headers before the refused one, which the 500 would be sent with
    response.statusMessage = '';
    response.getHeaderNames().forEach(name => response.removeHeader(name));
    sendPage(response, { html: FALLBACK, status: 500 });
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
  // A page xd prerender wrote, at the exact path and query string of its route
  const written = prerendered.get(url);
  if (written) {
    const document = await readPrerendered(written.file);
    if (document !== undefined) {
      answerPage(response, { html: '', status: written.status, headers: written.headers }, document);
      return;
    }
  }

  const { pathname } = new URL(url, 'http://localhost');
  const extension = extname(pathname);
  const content = await readBuildFile(pathname);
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
    page = toRenderedPage(await render(url, toPageRequest(url, request.headers, undefined, left.signal)));
  } catch (error) {
    if (left.signal.aborted) {
      return;
    }

    console.error(error);
    page = { html: FALLBACK, status: 500 };
  }

  answerPage(response, page);
  // Closes a connection nothing crosses for a minute, or two while a page is left to send: a visitor never reading it would have the server hold it for good
}).setTimeout(60_000).listen(port, () => console.log(\`Listening on http://localhost:\${port}\`));
`;
}
