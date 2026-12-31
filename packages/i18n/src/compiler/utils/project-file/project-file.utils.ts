import { readFileSync, type Stats } from 'node:fs';

/**
 * The size of the largest file read, in bytes, as in `@xaendar/design-tokens`: far beyond what anyone writes.
 */
const MAX_SIZE = 10 * 1024 * 1024;

/**
 * Reads a file of a project for the editor, which opens the projects of others too. Only a true file of a reasonable size is
 * read: a link to a device never ends (`/dev/zero`), and would exhaust the memory. So would the files Linux makes up as they
 * are read (`/proc/self/pagemap`), which tell a size of zero: they are never opened.
 *
 * @param path - The path of the file.
 * @param stats - What the system says of it.
 * @returns The text.
 * @throws When it is no such file, or cannot be read.
 */
export function readProjectFile(path: string, stats: Stats): string {
  if (!stats.isFile() || stats.size > MAX_SIZE) {
    throw new Error(`${path} is no file, or too large to be read by the editor`);
  }

  return stats.size ? readFileSync(path, 'utf-8') : '';
}
