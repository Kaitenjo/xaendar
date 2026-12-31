import { statSync } from 'node:fs';
import type { CatalogFile } from '../../types/catalog-file.type';
import type { Span } from '@xaendar/compiler/extension';
import { readProjectFile } from '../project-file/project-file.utils';

/**
 * What was read of each catalog, keyed by its path, with the time and the size it had.
 */
const cache = new Map<string, { mtimeMs: number, size: number, catalog: CatalogFile | undefined }>();

/**
 * Reads a catalog file, as `xd extract-i18n` reads it, for the editor: a JSON object of the id of each message and its text.
 * The file is read again when it changes (its time and its size), never twice otherwise. It never throws and never waits for
 * anything but the file system: a file that does not exist, cannot be read, is larger than 10 MB, is not JSON or holds anything but texts is `undefined`,
 * for the editor to leave out what it would have said of it.
 *
 * @param path - The absolute path of the file.
 * @returns The catalog, `undefined` when it cannot be used.
 */
export function readCatalogFile(path: string): CatalogFile | undefined {
  try {
    const stats = statSync(path);
    const { mtimeMs, size } = stats;
    const cached = cache.get(path);
    if (cached?.mtimeMs === mtimeMs && cached.size === size) {
      return cached.catalog;
    }

    const catalog = parseCatalog(readProjectFile(path, stats));
    cache.set(path, { mtimeMs, size, catalog });
    return catalog;
  } catch {
    cache.delete(path);
    return undefined;
  }
}

/**
 * Reads the text of a catalog.
 *
 * @param text - The text of the file.
 * @returns The catalog, `undefined` when it is not a JSON object of texts.
 */
function parseCatalog(text: string): CatalogFile | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }

  const entries = new Map<string, string>();
  for (const [id, translation] of Object.entries(parsed)) {
    if (typeof translation !== 'string') {
      return undefined;
    }

    entries.set(id, translation);
  }

  return { entries, text };
}

/**
 * Finds the key of a message in the text of a catalog.
 *
 * @param text - The text of the file.
 * @param id - The id of the message.
 * @returns The span of the key, quotes included, `undefined` when the text holds no such key.
 */
export function findCatalogKey(text: string, id: string): Span | undefined {
  const key = JSON.stringify(id);
  for (let index = text.indexOf(key); index !== -1; index = text.indexOf(key, index + 1)) {
    let next = index + key.length;
    while (text[next] === ' ' || text[next] === '\t' || text[next] === '\n' || text[next] === '\r') {
      next++;
    }

    if (text[next] === ':') {
      return { start: index, end: index + key.length };
    }
  }

  return undefined;
}
