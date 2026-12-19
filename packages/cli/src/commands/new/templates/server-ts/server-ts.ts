import { SSR_OUTLET } from '../../../../utils/xaendar-config/xaendar-config.utils';

/**
 * Generates the content of the server of the application in production, `server.ts`, run by `npm run serve` once the
 * project is built: it uses `node:http`, and `toSameOriginPath` and the page helpers of `@xaendar/common`, so the project needs no other
 * dependency.
 *
 * It serves the files of the build of the browser as they are, and renders every other page with the entry built for the
 * server, in place of `<!--xd-ssr-->` in `index.html`, which is never served as it is, whatever the path reading it
 * (`/Index.html` on a file system ignoring the case of a name): a path naming no file of the build is a page, a dot in
 * it included (`/users/john.doe`), but for the extensions of the files of a build (`.js`, `.css`…), which get a 404. The
 * entry receives the path of the request with its query string, which
 * keeps the origin of any base it is resolved against: a request for `//evil.com/x` is not a URL of `evil.com`, and a
 * target that cannot be parsed is the root rather than an error stopping the server. The entry gives the HTML of the
 * page, or a `RenderedPage` of `@xaendar/common` (as `renderPage` of `@xaendar/ssr` gives it): the page is answered with
 * its status (200 by default) and its title in place of the one of `index.html`, a redirect with its `Location` and no
 * body. A page the server fails to render gets the root component without content, which the browser renders, with a
 * 500. An entry built without `render` stops the server
 * as it starts: every page would fall back, and the rendering on the server would be off without notice. The entry is
 * imported by its URL, which TypeScript does not resolve: the project type-checks before its first build too.
 *
 * @param componentName - The root component name derived from the project name (e.g. `my-app-root`).
 * @returns The formatted TypeScript source string.
 */
export function serverTs(componentName: string): string {
  return `import { fillPageTemplate, isRedirectPage, type RenderedPage, toPageRequest, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';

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
 * The template of the pages, never served as it is: neither under its name nor under another one reading the same
 * file, as \`/Index.html\` on a file system ignoring the case of a name.
 */
const INDEX = join(CLIENT_DIR, 'index.html');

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
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

const templateFile = await readFile(INDEX);
const template = templateFile.toString('utf-8');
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
 * @returns The content of the file, \`undefined\` when the path names none, a folder or the template of the pages.
 */
async function readBuildFile(pathname: string): Promise<Buffer | undefined> {
  try {
    const path = normalize(join(CLIENT_DIR, decodeURIComponent(pathname)));
    const inside = relative(CLIENT_DIR, path);
    if (path === INDEX || inside === '..' || inside.startsWith(\`..\${sep}\`) || isAbsolute(inside)) {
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
 * Answers a page, with the headers its routes give: a redirect with its status and its \`Location\`, any other page with its status, 200 by default, its
 * HTML in place of \`${SSR_OUTLET}\` and its title in place of the one of the template.
 *
 * @param response - The response.
 * @param page - The page.
 */
function sendPage(response: ServerResponse, page: RenderedPage): void {
  if (isRedirectPage(page)) {
    response.writeHead(page.status!, { ...headersBut(page, 'location'), Location: page.location }).end();
    return;
  }

  response.writeHead(page.status ?? 200, { ...headersBut(page, 'content-type'), 'Content-Type': 'text/html; charset=utf-8' });
  response.end(fillPageTemplate(template, '${SSR_OUTLET}', page));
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
 * status or a header: a status out of range, a \`Location\` holding a line break. Thrown out of the handler of a
 * request, such an error would be an unhandled rejection, ending the server for every request.
 *
 * @param response - The response.
 * @param page - The page.
 */
function answerPage(response: ServerResponse, page: RenderedPage): void {
  try {
    sendPage(response, page);
  } catch (error) {
    console.error(error);
    if (response.headersSent) {
      response.destroy();
      return;
    }

    // The status refused left its reason phrase on the response, which the 500 would be sent with
    response.statusMessage = '';
    sendPage(response, { html: FALLBACK, status: 500 });
  }
}

createServer(async (request, response) => {
  // The path with its query string, on the origin of any base it is resolved against
  const url = toSameOriginPath(request.url ?? '/');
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

  let page: RenderedPage;
  try {
    page = toRenderedPage(await render(url, toPageRequest(url, request.headers)));
  } catch (error) {
    console.error(error);
    page = { html: FALLBACK, status: 500 };
  }

  answerPage(response, page);
}).listen(port, () => console.log(\`Listening on http://localhost:\${port}\`));
`;
}
