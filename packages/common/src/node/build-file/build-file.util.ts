import { type FileHandle, open, readFile, realpath } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join, normalize, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseByteRange } from '../byte-range/byte-range.util';
import type { Site } from '../types/destination.type';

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
 * A file of a build, open: who asked for it closes it.
 */
export type BuildFile = {
  readonly handle: FileHandle;
  /**
   * Its bytes, and the milliseconds of its last change.
   */
  readonly size: number;
  readonly modified: number;
};

/**
 * What `open` fails with for a path naming no file, as any visitor can ask for: any other error is one of the server, which
 * cannot tell that the file is missing (no file descriptor left, no permission).
 */
const NO_FILE_CODES: ReadonlySet<string | undefined> = new Set(['ENOENT', 'ENOTDIR', 'EISDIR', 'ELOOP', 'ENAMETOOLONG', 'EINVAL', 'ERR_INVALID_ARG_VALUE']);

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
 * Opens the file of the build of the browser a path names, never one outside of the build: one its path reaches going up (an
 * encoded `..%2F`), or on another root.
 *
 * @param site - The build.
 * @param pathname - The path of the request, still encoded.
 * @returns A promise resolving to the file, `undefined` when the path names none, a folder, a template of the pages or a file
 * `xd prerender` wrote, rejecting when the server cannot read it.
 */
export async function openBuildFile(site: Site, pathname: string): Promise<BuildFile | undefined> {
  if (!pathname.startsWith(site.prefix)) {
    return undefined;
  }

  const path = normalize(join(site.clientDir, decodePath(pathname.slice(site.prefix.length))));
  if (!isInBuild(site, path) || !isListable(site, path) || await isHidden(site, path)) {
    return undefined;
  }

  const handle = await open(path).catch((error: NodeJS.ErrnoException) => NO_FILE_CODES.has(error.code) ? undefined : Promise.reject(error));
  if (!handle) {
    return undefined;
  }

  let file: BuildFile | undefined;
  try {
    const stats = await handle.stat();
    if (stats.isFile() && !await isTemplate(site, handle, stats.size)) {
      file = { handle, size: stats.size, modified: Math.trunc(stats.mtimeMs) };
    }
  } finally {
    if (!file) {
      await handle.close();
    }
  }

  return file;
}

/**
 * Sends a file of a build and closes it: in pieces, as fast as the visitor reads them, so that a slow one holds none of it in
 * memory, or the part a `Range` header asks for, as a browser seeking in a video or resuming a download does. A browser asking
 * whether the file it holds is still the one of the build is told so alone (304).
 *
 * @param request - The request.
 * @param response - The response.
 * @param file - The file.
 * @param type - Its content type.
 */
export async function sendBuildFile(request: IncomingMessage, response: ServerResponse, { handle, size, modified }: BuildFile, type: string): Promise<void> {
  const etag = `"${size.toString(36)}-${modified.toString(36)}"`;
  const { range, 'if-range': unchanged = etag } = request.headers;
  // A download resumed after the file changed starts again
  const part = request.method === 'GET' && unchanged === etag ? parseByteRange(range, size) : undefined;
  response.setHeader('Accept-Ranges', 'bytes');
  response.setHeader('ETag', etag);
  if ((request.method === 'GET' || request.method === 'HEAD') && isHeld(request.headers['if-none-match'], etag)) {
    await handle.close();
    response.writeHead(304).end();
    return;
  }

  if (part === null) {
    await handle.close();
    response.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    return;
  }

  const { start, end } = part ?? { start: 0, end: size - 1 };
  response.writeHead(part ? 206 : 200, { 'Content-Type': type, 'Content-Length': end - start + 1, ...(part && { 'Content-Range': `bytes ${start}-${end}/${size}` }) });
  if (request.method === 'HEAD' || !size) {
    await handle.close();
    response.end();
    return;
  }

  const content = handle.createReadStream({ start, end });
  // Closed once sent, or once the visitor left, which is no error of the server: pipeline leaves it open for one who left before
  await pipeline(content, response).catch(() => content.destroy());
}

/**
 * Reads the file of a page `xd prerender` wrote, never one outside of the build, as `prerendered.json` names it.
 *
 * @param site - The build.
 * @param file - The file, relative to the build of the browser.
 * @returns The HTML of the page, `undefined` when the file cannot be read: the page is rendered then.
 */
export async function readPrerendered(site: Site, file: string): Promise<string | undefined> {
  const path = join(site.clientDir, file);
  return isInBuild(site, path) ? readFile(path, 'utf-8').catch(() => undefined) : undefined;
}

/**
 * Gives the key of a file of the build the server compares, as a file system ignoring the case or the normalization of a name
 * (macOS, Windows) reads it: `/ABOUT/INDEX.HTML`, or a name decomposed in NFD, reads the file of a page `xd prerender` wrote.
 *
 * @param path - The absolute path of the file.
 * @returns The key.
 */
export function toFileKey(path: string): string {
  return path.normalize('NFC').toLowerCase();
}

/**
 * Tells whether a visitor holds a file already, by the `If-None-Match` of the request.
 *
 * @param held - The header: the tags of the files held, or `*` for any.
 * @param etag - The tag of the file.
 * @returns `true` when the visitor holds it.
 */
function isHeld(held: string | undefined, etag: string): boolean {
  // A proxy compressing the file marks its tag as weak
  return held !== undefined && held.split(',').some(tag => ['*', etag, `W/${etag}`].includes(tag.trim()));
}

/**
 * Tells whether a path is one a folder can list. Windows opens a file under other names too: followed by a separator
 * (`index.html/`), which the other systems refuse, or by the name of its stream (`index.html::$DATA`).
 *
 * @param site - The build.
 * @param path - The absolute path, inside the build.
 * @returns `false` when no folder lists it.
 */
function isListable({ clientDir }: Site, path: string): boolean {
  return !path.endsWith(sep) && !(process.platform === 'win32' && relative(clientDir, path).includes(':'));
}

/**
 * Tells whether a path names a file the server hides, by its name or by the short one Windows gives it (`INDEX~1.HTM`), which
 * the system is asked about only for a path holding a `~`.
 *
 * @param site - The build.
 * @param path - The absolute path, inside the build.
 * @returns A promise resolving to `true` when it does.
 */
async function isHidden({ clientDir, hiddenFiles }: Site, path: string): Promise<boolean> {
  if (hiddenFiles.has(toFileKey(path))) {
    return true;
  }

  if (!relative(clientDir, path).includes('~')) {
    return false;
  }

  // The folder of the build may be reached through a link
  const real = await Promise.all([realpath(clientDir), realpath(path)]).catch(() => undefined);
  return !!real && hiddenFiles.has(toFileKey(join(clientDir, relative(...real))));
}

/**
 * Tells whether a file is a template of the pages under another name: its content tells it on any file system.
 *
 * @param site - The build.
 * @param handle - The file.
 * @param size - Its bytes: one of any other size is not read.
 * @returns `true` when it is one.
 */
async function isTemplate({ templates }: Site, handle: FileHandle, size: number): Promise<boolean> {
  const sameSize = templates.filter(template => template.length === size);
  if (!sameSize.length) {
    return false;
  }

  const content = await handle.readFile();
  return sameSize.some(template => template.equals(content));
}

/**
 * Tells whether a path is inside the build of the browser: not one reached going up, nor on another root.
 *
 * @param site - The build.
 * @param path - The absolute path.
 * @returns `true` when the path is inside the build.
 */
function isInBuild(site: Site, path: string): boolean {
  const inside = relative(site.clientDir, path);
  return inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside);
}
