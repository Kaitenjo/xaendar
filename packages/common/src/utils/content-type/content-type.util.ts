/**
 * The content type of the files of a build, by extension in lower case: a path ending with one of them, `.html` aside, names a
 * file, missing when the build holds none, rather than a page.
 */
export const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.avif': 'image/avif',
  '.css': 'text/css',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.map': 'application/json',
  '.mjs': 'text/javascript',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webm': 'video/webm',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml'
};

/**
 * Decodes the path of a request, which may hold any character of a name encoded (`/logo%2Esvg`).
 *
 * @param pathname - The path, encoded.
 * @returns The path decoded, or as it is when it cannot be (`/100%.txt`).
 */
export function decodePath(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

/**
 * Gives the extension of the file a path names, in lower case, since a file system may hold a name in any case (`logo.SVG`).
 *
 * @param pathname - The path of the request, encoded.
 * @returns The extension with its dot, empty for a path without one.
 */
export function getExtension(pathname: string): string {
  return /[^/](\.[^./]*)\/*$/.exec(decodePath(pathname))?.[1].toLowerCase() ?? '';
}

/**
 * Tells whether a path ending with an extension names a file of a build, a 404 when the build holds none, rather than a page: a dot
 * does not make a path a file (`/users/john.doe`), and a page may end with `.html`.
 *
 * @param extension - The extension, as {@link getExtension} gives it.
 * @returns `true` when it names a file.
 */
export function isFileExtension(extension: string): boolean {
  return extension !== '.html' && Object.hasOwn(CONTENT_TYPES, extension);
}
