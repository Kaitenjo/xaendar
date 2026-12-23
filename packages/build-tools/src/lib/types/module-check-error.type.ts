/**
 * The errors the compiler extensions found in a module, as the hooks of Vite fail with them: the terminal and the overlay of
 * the dev server show the file and the line of the first one.
 */
export type ModuleCheckError = {
  /**
   * The errors, each one with its line, its column and its code.
   */
  readonly message: string;
  /**
   * The file.
   */
  readonly id: string;
  /**
   * Where the first error with a position is, `undefined` when none has one.
   */
  readonly loc?: {
    /**
     * The file.
     */
    readonly file: string;
    /**
     * The line, from 1.
     */
    readonly line: number;
    /**
     * The column, from 0.
     */
    readonly column: number;
  };
};
