import type { CatalogFile } from './catalog-file.type';

/**
 * One of the catalogs of a language, with the file it was read from.
 */
export type LocaleCatalog = CatalogFile & {
  /**
   * The absolute path of the file.
   */
  readonly path: string;
};
