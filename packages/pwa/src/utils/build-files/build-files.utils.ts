import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { BuildFile } from '../../types/build-file.type';
import { encodePath, patternToRegExp } from '../path-pattern/path-pattern.utils';

/**
 * The files an application needs to run: what search engines, servers and debuggers read (`robots.txt`, `sitemap.xml`, `_headers`, source
 * maps) and media, which browsers ask for in parts, are left out.
 */
const APPLICATION_FILE = /\.(?:m?js|css|html|wasm|json|webmanifest|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf)$/i;

/**
 * Hashes a content.
 *
 * @param content - The content.
 * @returns The start of its SHA-256 in base64, as the worker computes it, long enough to tell the versions of a file apart.
 */
export function hash(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('base64').slice(0, 12);
}

/**
 * Tells whether a file is a page.
 *
 * @param path - The path of the file.
 * @returns Whether it is, however its extension is written.
 */
export function isHtml(path: string): boolean {
  return /\.html$/i.test(path);
}

/**
 * Lists the folders some files are in.
 *
 * @param files - The files.
 * @returns The URL of each folder, relative to the root of the build and ending with `/`, empty for the root itself.
 */
export function listFolders(files: readonly BuildFile[]): string[] {
  return Array.from(new Set(files.map(({ url }) => url.slice(0, url.lastIndexOf('/') + 1))));
}

/**
 * Lists the files of a build the service worker stores.
 *
 * @param dir - The folder of the build.
 * @param exclude - The patterns of the ones left out.
 * @param pages - Whether its HTML files are stored: the pages of the server are not, but the ones `keep` names.
 * @param keep - The files stored whatever they are.
 * @returns The files, sorted by path.
 */
export function listBuildFiles(dir: string, exclude: readonly string[], pages: boolean, keep: readonly string[] = []): BuildFile[] {
  const isExcluded = createMatcher(exclude);
  return listPaths(dir)
    .filter(path => {
      const listed = isApplicationFile(path) && (pages || !isHtml(path)) && !isExcluded(path);
      return (listed || keep.includes(path)) && statSync(join(dir, path)).isFile();
    })
    .sort()
    .map(path => {
      const content = readFileSync(join(dir, path));
      return { path, url: toUrl(path), hash: hash(content), size: content.length };
    });
}

/**
 * Lists the pages of a build the service worker does not store, but the ones whose closest page is not stored either: the worker leaves
 * whatever is below that one to the server, and a folder left out may hold thousands (the reference of an API).
 *
 * @param dir - The folder of the build.
 * @param exclude - The patterns of the files left out.
 * @param stored - The files stored.
 * @returns Their URLs, relative to the root of the build and sorted.
 */
export function listExcludedPages(dir: string, exclude: readonly string[], stored: readonly BuildFile[]): string[] {
  const isExcluded = createMatcher(exclude);
  // Whether the page of each folder is left out
  const folders = new Map(stored.filter(({ url }) => url.endsWith('/')).map(({ url }) => [url, false]));
  // Sorted, a folder comes before what it holds
  return listPaths(dir).filter(path => isHtml(path) && isApplicationFile(path) && isExcluded(path)).map(toUrl).sort().filter(url => {
    let folder = url;
    do {
      folder = folder.replace(/[^/]*\/?$/, '') || './';
    } while (folder !== './' && !folders.has(folder));

    const listed = url === './' || !folders.get(folder);
    if (url.endsWith('/')) {
      folders.set(url, true);
    }

    return listed;
  });
}

/**
 * Lists what a folder holds, at any depth.
 *
 * @param dir - The folder.
 * @returns The paths of its files and folders, relative to it, with `/` separators.
 */
function listPaths(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf-8' }).map(path => path.replaceAll(sep, '/'));
}

/**
 * Tells whether an application may need a file to run. A folder starting with a dot (`.vite`) is no part of it.
 *
 * @param path - The path of the file in the build.
 * @returns Whether it does.
 */
function isApplicationFile(path: string): boolean {
  return APPLICATION_FILE.test(path) && !/(?:^|\/)\./.test(path);
}

/**
 * Creates the function telling the files some patterns match.
 *
 * @param patterns - The patterns.
 * @returns The function, given the path of a file in the build.
 */
function createMatcher(patterns: readonly string[]): (path: string) => boolean {
  const expressions = patterns.map(pattern => new RegExp(patternToRegExp(pattern)));
  return path => expressions.some(expression => expression.test(encodePath(path)));
}

/**
 * Gives the URL of a file.
 *
 * @param path - Its path in the build.
 * @returns Its URL, relative to the root of the build: the folder for the `index.html` in it, `./` for the one of the root.
 */
function toUrl(path: string): string {
  return encodePath(path).replace(/(^|\/)index\.html$/, '$1') || './';
}
