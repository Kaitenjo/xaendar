import type { I18nPlaceholder } from './i18n-placeholder.type';

/**
 * A message of an XLIFF file: what `toXliff` writes and `fromXliff` reads.
 */
export type XliffUnit = {
  /**
   * The id of the message in the catalogs.
   */
  readonly id: string;
  /**
   * The message in the language of the code, in the format of the catalogs.
   */
  readonly source: string;
  /**
   * Its translation in the format of the catalogs, `undefined` when it has none (an empty one is none).
   */
  readonly target?: string;
  /**
   * The meaning the marker gives the message, a note of the unit.
   */
  readonly meaning?: string;
  /**
   * The description the marker gives the message for the translators, a note of the unit.
   */
  readonly description?: string;
  /**
   * Where the message is written, `src/app/home.xd.component.html:3`, a note of the unit each.
   */
  readonly locations?: readonly string[];
  /**
   * The placeholders of the message, which tell the translators the expression or the tag behind each one. `fromXliff` gives
   * none: the file shows them, and only their names come back.
   */
  readonly placeholders?: readonly I18nPlaceholder[];
};
