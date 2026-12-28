/**
 * A message of the source catalog of a project, with what the translators are told of it.
 */
export type CatalogEntry = {
  /**
   * The message, in the format of the catalogs.
   */
  readonly text: string;
  /**
   * The meaning the marker gives it, if any.
   */
  readonly meaning?: string;
  /**
   * The description the marker gives it, if any.
   */
  readonly description?: string;
  /**
   * Where it is written, `file:line` each, without repeating one.
   */
  readonly locations: readonly string[];
};
