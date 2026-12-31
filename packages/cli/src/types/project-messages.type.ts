import type { I18nProblem } from './i18n-problem.type';
import type { LocatedMessage } from './located-message.type';

/**
 * The messages of the code and of the templates of a project (see `extractProjectMessages`).
 */
export type ProjectMessages = {
  /**
   * The messages, in the order of the files and the order they are written in each.
   */
  readonly messages: readonly LocatedMessage[];
  /**
   * What could not be read, and the ids shared by different messages.
   */
  readonly problems: readonly I18nProblem[];
  /**
   * How many templates were read.
   */
  readonly templates: number;
  /**
   * How many modules write messages with `msg`.
   */
  readonly modules: number;
  /**
   * The ids of the messages of the libraries of its workspace, which are not messages of the project, but which its build
   * translates from its catalogs.
   */
  readonly libraryIds: ReadonlySet<string>;
};
