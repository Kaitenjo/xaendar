import type { Rolldown } from 'vite';

/**
 * Collects a chunk and the ones it imports statically, directly or not.
 *
 * @param bundle - The files of the build.
 * @param fileName - The name of the chunk.
 * @param files - The names collected so far, which the ones of the chunk are added to.
 * @returns The names.
 */
export function collectChunkFiles(bundle: Rolldown.OutputBundle, fileName: string, files: Set<string>): Set<string> {
  const file = bundle[fileName];
  // An import of the build left out of it (`external`) is no file of it
  if (file?.type === 'chunk' && !files.has(fileName)) {
    files.add(fileName);
    file.imports.forEach(imported => collectChunkFiles(bundle, imported, files));
  }

  return files;
}
