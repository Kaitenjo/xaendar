import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { BuildFile } from '../../types/build-file.type';
import { encodePath, patternToRegExp } from '../path-pattern/path-pattern.utils';

/**
 * The files an application needs to run: what search engines, servers and debuggers read (`robots.txt`, `sitemap.xml`, `_headers`, source
 * maps) and media, which browsers ask for in parts, are left out.
 */
const APPLICATION_FILE = /\.(?:m?js|css|html|wasm|json|webmanifest|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf)$/;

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
  const patterns = exclude.map(pattern => new RegExp(patternToRegExp(pattern)));
  return readdirSync(dir, { recursive: true, encoding: 'utf-8' })
    .map(path => path.replaceAll(sep, '/'))
    .filter(path => {
      const url = encodePath(path);
      // A folder starting with a dot (.vite) is no part of the application
      const listed = APPLICATION_FILE.test(path) && !/(?:^|\/)\./.test(path) && (pages || !path.endsWith('.html')) && !patterns.some(pattern => pattern.test(url));
      return (listed || keep.includes(path)) && statSync(join(dir, path)).isFile();
    })
    .sort()
    .map(path => {
      const content = readFileSync(join(dir, path));
      return { path, url: encodePath(path).replace(/(^|\/)index\.html$/, '$1') || './', hash: hash(content), size: content.length };
    });
}
