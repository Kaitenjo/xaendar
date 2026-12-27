/**
 * The options of the `designTokens` plugin.
 */
export type DesignTokensOptions = {
  /**
   * The stylesheets of the design tokens, in the order the pages link them: files of the project (`src/tokens.css`) or
   * files a package exports (`@acme/ui/tokens.css`).
   */
  readonly tokens: readonly string[];
  /**
   * The folder of the project, which the stylesheets are found from. Defaults to the root of Vite.
   */
  readonly dir?: string;
  /**
   * The folders whose files are checked besides the root of Vite, relative to `dir`, in it or out of it: the ones of the
   * libraries of a workspace.
   */
  readonly folders?: readonly string[];
};
