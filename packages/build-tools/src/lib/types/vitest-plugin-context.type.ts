/**
 * What the `configureVitest` hook reads of the context Vitest gives it: written here, for a project whose specs run in
 * another tool to install no Vitest.
 */
export type VitestPluginContext = {
  /**
   * Adds a function to the ones asked for the key of a module in the cache Vitest keeps on the disk, `undefined` in a
   * version of Vitest without it.
   *
   * @param generator - The function, giving `false` for a module to transform at each run.
   */
  defineCacheKeyGenerator?(generator: (context: { id: string, sourceCode: string }) => false | undefined): void;
};
