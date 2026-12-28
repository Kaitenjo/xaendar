import type { XliffUnit } from './xliff-unit.type';

/**
 * An XLIFF 2.0 file, as `fromXliff` reads it.
 */
export type XliffDocument = {
  /**
   * The language of the messages of the code (`srcLang`).
   */
  readonly sourceLocale: string;
  /**
   * The language of the translations (`trgLang`), `undefined` for a file that tells none.
   */
  readonly targetLocale?: string;
  /**
   * The messages, in the order the file holds them.
   */
  readonly units: readonly XliffUnit[];
};
