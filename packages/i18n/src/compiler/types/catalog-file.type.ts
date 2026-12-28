/**
 * A catalog file the editor read: what `xd extract-i18n` writes, a JSON object of the id of each message and its text.
 */
export type CatalogFile = {
  /**
   * The text of each message by its id.
   */
  readonly entries: ReadonlyMap<string, string>;
  /**
   * The text of the file, which the places of the keys are found in.
   */
  readonly text: string;
};
