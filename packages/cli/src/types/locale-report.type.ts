import type { I18nProblem } from './i18n-problem.type';

/**
 * What the check of the translations of a language found (see `checkLocale`).
 */
export type LocaleReport = {
  /**
   * The problems: messages with no translation, translations no longer used, translations that are not valid.
   */
  readonly problems: I18nProblem[];
  /**
   * How many messages have a valid translation.
   */
  translated: number;
  /**
   * How many messages are translated by another catalog of the language.
   */
  inherited: number;
  /**
   * How many messages have no translation, whether `missing` makes it a problem or not.
   */
  missing: number;
  /**
   * How many translations are not valid for their message.
   */
  invalid: number;
  /**
   * The ids of the catalog that are no longer messages of the project.
   */
  readonly unused: string[];
};
