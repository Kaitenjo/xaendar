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
   * Other folders whose files are read, relative to `dir`, in it or out of it: the ones of the libraries of a workspace.
   */
  readonly folders?: readonly string[];
  /**
   * The folders and the files which are not read, relative to `dir`, as the folder the build writes. They are paths, not
   * patterns. `build` at the top of `dir` and of each of `folders`, and at any depth `node_modules`, `dist`, `coverage`,
   * `storybook-static` and the hidden folders never are, but for the ones `folders` lists. A stylesheet left out is still read
   * when a file of the project imports it.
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
