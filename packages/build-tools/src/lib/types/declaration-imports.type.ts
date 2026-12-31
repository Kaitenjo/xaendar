/**
 * What the declarations of a module of a library import: the ones TypeScript emits, where an import only the code reads
 * is gone and a type-only one is left, or the ones written by hand.
 */
export type DeclarationImports = {
  /**
   * The modules of the library, by absolute path.
   */
  readonly modules: Set<string>;
  /**
   * The packages, by name: `@types/node` for the modules of Node.
   */
  readonly packages: Set<string>;
};
