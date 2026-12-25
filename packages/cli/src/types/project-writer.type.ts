/**
 * What a command adding something to a project writes its files with, remembering them for the summary it prints.
 */
export type ProjectWriter = {
  /**
   * The paths of the files written, relative to the project.
   */
  readonly written: readonly string[];
  /**
   * Writes a file, creating its folder.
   *
   * @param path - Its path, absolute.
   * @param content - Its content.
   */
  readonly write: (path: string, content: string) => void;
  /**
   * Writes a file, unless it exists: what the project has is left as it is.
   *
   * @param path - Its path, absolute.
   * @param content - Its content.
   */
  readonly create: (path: string, content: string) => void;
};
