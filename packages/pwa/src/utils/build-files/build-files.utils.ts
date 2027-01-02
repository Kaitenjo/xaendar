import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { BuildFile } from '../../types/build-file.type';
import type { PwaOptions } from '../../types/pwa-options.type';
import { encodePath, patternToRegExp } from '../path-pattern/path-pattern.utils';

/**
 * The files an application needs to run: what search engines, servers and debuggers read (`robots.txt`, `sitemap.xml`, `_headers`, source
 * maps) and media, which browsers ask for in parts, are left out.
 */
const APPLICATION_FILE = /\.(?:m?js|css|html|wasm|json|webmanifest|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf)$/i;

/**
 * What a host does not serve as a file, or a tool keeps for itself: a name starting with a dot (`.vite`) and one without an extension in
 * the root (`_headers`, `CNAME`). Never stored, since one file the worker cannot download fails the whole installation.
 */
const HIDDEN_FILE = /(?:^|\/)\.|^[^./]+$/;

/**
 * What only servers, search engines and debuggers read: the texts of the root (`robots.txt`, `sitemap.xml`; the ones of a folder are the
 * application's), source maps and the compressed copies of other files.
 */
const SERVER_FILE = /^[^/]*\.(?:txt|xml)$|\.(?:map|gz|br|zst)$/i;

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
 * @param patterns - The ones of the files left out and of the ones stored whatever their type, when a page
 *   asks for them (`lazy`) or in advance (`include`): the first of the three wins.
 * @param pages - Whether its HTML files are stored: the pages of the server are not, but the ones `keep` names.
 * @param keep - The files stored in advance whatever they are.
 * @returns The files, sorted by path.
 */
export function listBuildFiles(dir: string, { exclude = [], include = [], lazy = [] }: Pick<PwaOptions, 'exclude' | 'include' | 'lazy'>, pages: boolean, keep: readonly string[] = []): BuildFile[] {
  const isExcluded = createMatcher(exclude);
  const isIncluded = createMatcher(include);
  const isLazy = createMatcher(lazy);
  return listPaths(dir)
    .filter(path => keep.includes(path) || (isStorable(path, pages) && (APPLICATION_FILE.test(path) || isIncluded(path) || isLazy(path)) && !isExcluded(path)))
    .sort()
    .map(path => {
      const content = readFileSync(join(dir, path));
      return { path, url: toUrl(path), hash: hash(content), size: content.length, lazy: !keep.includes(path) && isLazy(path) };
    });
}

/**
 * Lists the files of a build an application may ask for which the service worker does not store, but the ones left out on purpose. Its
 * pages are not among them: the server answers those.
 *
 * @param dir - The folder of the build.
 * @param exclude - The patterns of the files left out.
 * @param stored - The files stored.
 * @returns Their paths, sorted.
 */
export function listMissingFiles(dir: string, exclude: readonly string[], stored: readonly BuildFile[]): string[] {
  const isExcluded = createMatcher(exclude);
  const known = new Set(stored.map(({ path }) => path));
  return listPaths(dir).filter(path => !known.has(path) && isStorable(path, false) && !SERVER_FILE.test(path) && !isExcluded(path)).sort();
}

/**
 * Finds the patterns which match no file the service worker may store, as the name of a folder alone (`models`).
 *
 * @param dir - The folder of the build.
 * @param patterns - The patterns.
 * @param pages - Whether the HTML files of the build are stored.
 * @returns The ones with no file.
 */
export function listUnusedPatterns(dir: string, patterns: readonly string[], pages: boolean): string[] {
  const paths = listPaths(dir).filter(path => isStorable(path, pages));
  return patterns.filter(pattern => !paths.some(createMatcher([pattern])));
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
  return listPaths(dir).filter(path => isHtml(path) && isStorable(path, true) && isExcluded(path)).map(toUrl).sort().filter(url => {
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
 * Lists the files of a folder, at any depth.
 *
 * @param dir - The folder.
 * @returns Their paths, relative to it, with `/` separators.
 */
function listPaths(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf-8' }).filter(path => statSync(join(dir, path)).isFile()).map(path => path.replaceAll(sep, '/'));
}

/**
 * Tells whether the service worker may store a file, whatever the patterns say.
 *
 * @param path - The path of the file in the build.
 * @param pages - Whether the HTML files are stored.
 * @returns Whether it may.
 */
function isStorable(path: string, pages: boolean): boolean {
  return !HIDDEN_FILE.test(path) && (pages || !isHtml(path));
}

/**
 * Creates the function telling the files some patterns match.
 *
 * @param patterns - The patterns.
 * @returns The function, given the path of a file in the build.
 */
export function createMatcher(patterns: readonly string[]): (path: string) => boolean {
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
