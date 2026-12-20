/**
 * A secondary entry of the package of a library (see `XaendarLibraryOptions['entries']`), as its build reads it.
 */
export type LibrarySecondaryEntry = {
  /**
   * The name of its module in the build: its path relative to the folder of the entry, without extension
   * (`testing/index`), the one of its JavaScript and of its declarations.
   */
  readonly name: string;
  /**
   * Whether its module runs code of its own when it is evaluated, which the package lists among its side effects.
   */
  readonly sideEffects: boolean;
};
