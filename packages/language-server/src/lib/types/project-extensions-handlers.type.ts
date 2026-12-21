/**
 * What `ProjectExtensions` tells the server while it loads the extensions of the projects.
 */
export type ProjectExtensionsHandlers = {
  /**
   * Logs an error: the extensions of a project that could not be loaded.
   */
  readonly error: (error: unknown) => void;
  /**
   * Logs a warning.
   */
  readonly warn: (message: string) => void;
  /**
   * Asks the client to watch the files the extensions of a project are loaded from, which the server reloads them when they
   * change: told each time a project is loaded, with all its files.
   */
  readonly watch: (files: readonly string[]) => void;
};
