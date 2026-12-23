/**
 * What `toXliff` writes in the head of the file.
 */
export type XliffOptions = {
  /**
   * The language of the messages of the code (`srcLang`).
   */
  readonly sourceLocale: string;
  /**
   * The language of the translations (`trgLang`).
   */
  readonly targetLocale: string;
  /**
   * The file the messages come from (`original` of the `<file>`), when the tool needs to know it.
   */
  readonly original?: string;
};
