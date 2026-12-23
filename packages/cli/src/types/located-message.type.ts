import type { I18nMessage } from '@xaendar/i18n/compiler';

/**
 * A message of the project and where it is written.
 */
export type LocatedMessage = {
  /**
   * The message.
   */
  readonly message: I18nMessage;
  /**
   * The file writing it, relative to the project.
   */
  readonly file: string;
  /**
   * Its line in the file, from 1.
   */
  readonly line: number;
};
