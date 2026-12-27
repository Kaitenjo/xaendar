import { readFile } from 'node:fs/promises';
import { isAbsolute, join, normalize, relative, sep } from 'node:path';
import type { Site } from '../types/destination.type';

/**
 * The content type of the files of a build, by extension: a path ending with one of them, `.html` aside, names a file,
 * missing when the build holds none, rather than a page.
 */
export const CONTENT_TYPES: Readonly<Record<string, string>> = {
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
 * Reads the file of the build of the browser a path names, never one outside of the build: one its path reaches going up (an
 * encoded `..%2F`), or on another root.
 *
 * @param site - The build.
 * @param pathname - The path of the request, still encoded.
 * @returns The content of the file, `undefined` when the path names none, a folder, a template of the pages or a file `xd prerender`
 * wrote.
 */
export async function readBuildFile(site: Site, pathname: string): Promise<Buffer | undefined> {
  if (!pathname.startsWith(site.prefix)) {
    return undefined;
  }

  try {
    const path = normalize(join(site.clientDir, decodeURIComponent(pathname.slice(site.prefix.length))));
    if (site.hiddenFiles.has(toFileKey(path)) || !isInBuild(site, path)) {
      return undefined;
    }

    const content = await readFile(path);
    // A template under another name: its content tells it on any file system
    return site.templates.some(template => content.equals(template)) ? undefined : content;
  } catch {
    // A path that cannot be decoded, a missing file or a folder
    return undefined;
  }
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
