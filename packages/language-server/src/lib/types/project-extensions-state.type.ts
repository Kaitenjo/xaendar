import type { ExtensionRegistry } from '@xaendar/compiler';

/**
 * What the server holds of the extensions of a project (see `ProjectExtensions`).
 */
export type ProjectExtensionsState = {
  /**
   * The loading of the extensions, kept until a file that may change them changes: the registry, `undefined` for a project
   * without extensions or whose extensions cannot be loaded.
   */
  loading: Promise<ExtensionRegistry | undefined> | undefined;
  /**
   * The time each module loaded last was modified at, by its normalized path, which a later load compares to tell the ones
   * whose code changed.
   */
  loaded: ReadonlyMap<string, number>;
  /**
   * The normalized paths of the files whose change reloads the extensions: the modules of the extensions, and the ones
   * `xaendar.json` lists where the loading failed.
   */
  watched: ReadonlySet<string>;
};
