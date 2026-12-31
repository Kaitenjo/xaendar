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
   * Tells whether the code a folder names may run, as loading the extensions of a project imports their modules: asked for
   * the folder of the project, for the one of its `xaendar.json` and for the ones above whose `node_modules` it reaches.
   */
  readonly trusts: (dir: string, projectDir: string) => boolean;
  /**
   * Asks the client to watch the files the extensions of a project are loaded from, which the server reloads them when they
   * change: told each time a project is loaded, with all its files.
   */
  readonly watch: (files: readonly string[]) => void;
};
