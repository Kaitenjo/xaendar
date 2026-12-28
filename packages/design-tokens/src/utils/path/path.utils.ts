import { resolve } from 'node:path';

/**
 * Resolves the segments of a path into an absolute one, written with forward slashes whatever the system.
 *
 * @param segments - The segments.
 * @returns The path.
 */
export function resolvePosixPath(...segments: string[]): string {
  return resolve(...segments).replaceAll('\\', '/');
}

/**
 * Tells whether a path lies in a folder.
 *
 * @param path - The path, absolute, with forward slashes.
 * @param folder - The folder, written the same way.
 * @returns `true` when it does.
 */
export function isInFolder(path: string, folder: string): boolean {
  return path.startsWith(folder.endsWith('/') ? folder : `${folder}/`);
}
