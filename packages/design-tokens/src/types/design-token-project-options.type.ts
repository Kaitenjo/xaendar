/**
 * What a `DesignTokenProject` reads.
 */
export type DesignTokenProjectOptions = {
  /**
   * The folder of the project, whose files are read and which the stylesheets of the tokens are found from.
   */
  readonly dir: string;
  /**
   * The stylesheets of the design tokens: files of the project (`src/tokens.css`) or files a package exports
   * (`@acme/ui/tokens.css`).
   */
  readonly tokens: readonly string[];
  /**
   * The folders of the project which are not read, as the one the build writes. `node_modules`, `dist`, `coverage` and the
   * hidden folders never are.
   */
  readonly exclude?: readonly string[];
  /**
   * Gives the text of a file open in an editor, unsaved, `undefined` for any other, which is read from the disk.
   *
   * @param path - The path of the file.
   * @returns The text.
   */
  readonly readUnsaved?: (path: string) => string | undefined;
};
