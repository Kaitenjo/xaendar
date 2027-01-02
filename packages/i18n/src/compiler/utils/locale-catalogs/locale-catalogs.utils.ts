import type { LocaleCatalog } from '../../types/locale-catalog.type';
import { readCatalogFile } from '../catalog-file/catalog-file.utils';

/**
 * Reads the catalogs of a language, for the editor (see `readCatalogFile`).
 *
 * @param paths - The absolute paths of its files, in the order they are looked in.
 * @returns The catalogs in the same order, without the files that cannot be read.
 */
export function readLocaleCatalogs(paths: readonly string[]): LocaleCatalog[] {
  const catalogs = new Array<LocaleCatalog>();
  for (let i = 0; i < paths.length; i++) {
    const catalog = readCatalogFile(paths[i]);
    if (catalog) {
      catalogs.push({ ...catalog, path: paths[i] });
    }
  }

  return catalogs;
}

/**
 * Finds the catalog the translation of a message comes from: the first one with a text for it, as the build reads them.
 *
 * @param catalogs - The catalogs of the language.
 * @param id - The id of the message.
 * @returns The catalog, `undefined` when none translates the message.
 */
export function findTranslatingCatalog(catalogs: readonly LocaleCatalog[], id: string): LocaleCatalog | undefined {
  return catalogs.find(({ entries }) => entries.get(id));
}
