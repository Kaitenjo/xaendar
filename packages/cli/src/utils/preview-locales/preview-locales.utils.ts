import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { negotiateLocale } from '@xaendar/common';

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
 * below no language a 404, and a path below a language is the one of its build of the browser (`/it/about` is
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
    if (fallback && (request.method === 'GET' || request.method === 'HEAD') && ['', '.html'].includes(extname(inner)) && !isPage(join(root, locale, folder), inner)) {
      inner = '/index.html';
    }

    request.url = `${base}${locale}${folder}${inner}${search}`;
    next();
  };
}

/**
 * Tells whether a path of a build is a file, or a folder holding an `index.html`.
 *
 * @param build - The folder of the build of the browser of a language.
 * @param path - The path of the URL below the language, still encoded.
 * @returns Whether the build holds its page.
 */
function isPage(build: string, path: string): boolean {
  try {
    const file = join(build, decodeURIComponent(path));
    return isFile(file) || isFile(join(file, 'index.html'));
  } catch {
    // A path that cannot be decoded names no file
    return false;
  }
}

/**
 * Tells whether a path below the base names a file of the folder holding the languages.
 *
 * @param root - The folder.
 * @param path - The path, still encoded, without its first slash; the URL it is read from leaves no dot segment in it.
 * @returns Whether the folder holds the file.
 */
function isBuildFile(root: string, path: string): boolean {
  try {
    const file = join(root, decodeURIComponent(path));
    return file.startsWith(root + sep) && isFile(file);
  } catch {
    return false;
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
