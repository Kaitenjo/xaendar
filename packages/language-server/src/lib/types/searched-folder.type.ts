/**
 * A folder searched for component files (see `findComponentFiles`).
 */
export type SearchedFolder = {
  /**
   * The path its files are named with, through the link it was reached by, if any.
   */
  readonly path: string;
  /**
   * Its path on disk, with no link in it.
   */
  readonly realPath: string;
};
