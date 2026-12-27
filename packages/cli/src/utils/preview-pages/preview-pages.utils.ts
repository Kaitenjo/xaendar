import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

/**
 * Makes the middleware serving prerendered pages as a static host does, ahead of the files Vite's preview serves:
 * the page of a route at its own URL (`/about` is `about/index.html`, which the preview only gives `/about/`), and
 * for a path without file nor page the closest `404.html` going up its folders (`it/404.html`, then `404.html`),
 * with the status 404. Anything else, a file as a page asked with its slash, is left to the preview.
 *
 * @param root - The folder of the build.
 * @param base - The path the build is served below (`/shop/`), the `base` of the preview, which a path out of it is left to.
 * @returns The middleware.
 */
export function previewPages(root: string, base: string): (request: IncomingMessage, response: ServerResponse, next: () => void) => void {
  root = resolve(root);
  return (request, response, next) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const file = url.pathname.startsWith(base) ? fileOf(root, url.pathname.slice(base.length)) : undefined;
    if ((request.method !== 'GET' && request.method !== 'HEAD') || file === undefined || isFile(file) || isFile(`${file}.html`)) {
      next();
      return;
    }

    if (isFile(join(file, 'index.html'))) {
      // the page of the folder: asked as the preview serves it
      if (!url.pathname.endsWith('/')) {
        request.url = `${url.pathname}/${url.search}`;
      }

      next();
      return;
    }

    // the path is in the folder of the build: going up ends there
    for (let folder = file; ; folder = dirname(folder)) {
      const missing = join(folder, '404.html');
      if (isFile(missing)) {
        response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end(request.method === 'HEAD' ? undefined : readFileSync(missing));
        return;
      }

      if (folder === root) {
        break;
      }
    }

    next();
  };
}

/**
 * Reads the file a path of an URL names in the folder of the build.
 *
 * @param root - The folder of the build.
 * @param pathname - The path of the URL.
 * @returns The file, none for a path that cannot be decoded or leaving the folder.
 */
function fileOf(root: string, pathname: string): string | undefined {
  try {
    const file = join(root, decodeURIComponent(pathname));
    return file === root || file.startsWith(root + sep) ? file : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Tells whether a path is a file.
 *
 * @param path - The path.
 * @returns Whether a file is there.
 */
function isFile(path: string): boolean {
  return existsSync(path) && statSync(path).isFile();
}
