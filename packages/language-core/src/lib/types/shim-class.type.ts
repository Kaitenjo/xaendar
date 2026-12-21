/**
 * A class of a component a type-check shim imports (see `createShim`).
 */
export type ShimClass = {
  /**
   * The name of the class.
   */
  readonly name: string;
  /**
   * The name its module exports it as: `default` for a default export, another name for an export renaming it, its own
   * name otherwise (also when it is not exported, which TypeScript reports on the import).
   */
  readonly exportName: string;
};
