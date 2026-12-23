/**
 * What `xd extract-i18n` and `xd import-i18n` report about a file: an error, which makes the command fail, or a warning.
 */
export type I18nProblem = {
  /**
   * The file, relative to the project (the absolute path for one outside of it).
   */
  readonly file: string;
  /**
   * The line in the file, from 1, when the problem has one.
   */
  readonly line?: number;
  /**
   * Whether it fails the command.
   */
  readonly severity: 'error' | 'warning';
  /**
   * What is wrong, with how to fix it.
   */
  readonly message: string;
};
