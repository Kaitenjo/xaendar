import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { negotiateLocale } from '@xaendar/common';
import { isInside } from '../directory/directory.utils';

/**
 * What {@link previewLocales} needs to know of the builds.
 */
export type PreviewLocalesOptions = {
  /**
   * The folder holding the folder of each language (`dist`).
   */
  readonly root: string;
  /**
   * The path the application is served from, the `base` of the project as a path ending with a slash (`/`).
   */
  readonly base: string;
  /**
   * The languages built, the source one included.
   */
  readonly locales: readonly string[];
  /**
   * The language `/` answers when the visitor prefers none of the others.
   */
  readonly sourceLocale: string;
  /**
   * The folder of the build of the browser in the one of a language: `client` in a project rendering on the server,
   * empty in any other.
   */
  readonly clientFolder: string;
  /**
   * Whether a path without file is answered with the `index.html` of its language (a project of a single page), as the
   * preview does for a project without `i18n`.
   */
  readonly fallback: boolean;
  /**
   * Whether the languages share the files of the folder holding them (the mode `runtime`): the path of one of its files is
   * then left to the preview, no language naming it.
   */
  readonly shared?: boolean;
};

/**
 * Makes the middleware serving the builds of a project with `i18n` as the server of the application does, ahead of the
 * files Vite's preview serves from the folder holding them all: `/` answers a 302 to the language the visitor prefers
 * (the `Accept-Language` header, see `negotiateLocale`) with `Vary: Accept-Language`, `/it` a 308 to `/it/`, a path
 * below no language, or leading out of its build, a 404, and a path below a language is the one of its build of the browser (`/it/about` is
 * `it/client/about`), whose `index.html` answers the paths without file in a project of a single page.
 *
 * @param options - The builds.
 * @returns The middleware.
 */
export function previewLocales(options: PreviewLocalesOptions): (request: IncomingMessage, response: ServerResponse, next: () => void) => void {
  const { base, locales, sourceLocale, clientFolder, fallback, shared } = options;
  const root = resolve(options.root);
  const folder = clientFolder ? `/${clientFolder}` : '';
  return (request, response, next) => {
    const { pathname, search } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname === base) {
      const locale = negotiateLocale(request.headers['accept-language'], locales, sourceLocale);
      response.writeHead(302, { Location: `${base}${locale}/${search}`, Vary: 'Accept-Language' }).end();
      return;
    }

    const path = pathname.startsWith(base) ? pathname.slice(base.length) : '';
    const locale = path.split('/', 1)[0];
    if (!locales.includes(locale)) {
      if (shared && isBuildFile(root, path)) {
        next();
        return;
      }

      response.writeHead(404).end();
      return;
    }

    if (path === locale) {
      response.writeHead(308, { Location: `${base}${locale}/${search}` }).end();
      return;
    }

    let inner = path.slice(locale.length);
    const build = join(root, locale, clientFolder);
    const file = toFile(build, inner);
    // The preview keeps a path in the folder of every language alone, which holds the build of the server too
    if (!isInside(file, build)) {
      response.writeHead(404).end();
      return;
    }

    if (fallback && (request.method === 'GET' || request.method === 'HEAD') && ['', '.html'].includes(extname(inner)) && !isPage(file)) {
      inner = '/index.html';
    }

    request.url = `${base}${locale}${folder}${inner}${search}`;
    next();
  };
}

/**
 * Gives the path a path of a URL names in a folder, decoded as the preview decodes it: on Windows an encoded backslash
 * (`..%5C`), which the URL keeps, may lead out of it.
 *
 * @param folder - The folder.
 * @param path - The path of the URL below the folder, still encoded.
 * @returns The absolute path, the one written when it cannot be decoded.
 */
function toFile(folder: string, path: string): string {
  try {
    return join(folder, decodeURIComponent(path));
  } catch {
    return join(folder, path);
  }
}

/**
 * Tells whether a path of a build is a file, or a folder holding an `index.html`.
 *
 * @param file - The path.
 * @returns Whether the build holds its page.
 */
function isPage(file: string): boolean {
  return isFile(file) || isFile(join(file, 'index.html'));
}

/**
 * Tells whether a path below the base names a file of the folder holding the languages.
 *
 * @param root - The folder.
 * @param path - The path, still encoded, without its first slash.
 * @returns Whether the folder holds the file.
 */
function isBuildFile(root: string, path: string): boolean {
  const file = toFile(root, path);
  return isInside(file, root) && isFile(file);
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
