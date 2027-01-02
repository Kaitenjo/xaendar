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
   * The folder of the project, which the stylesheets are found from. Defaults to the root of Vite. The names its files declare
   * are known, but the dev server watches only the root of Vite, `folders` and the stylesheets of the tokens: a name added
   * anywhere else is known once it starts again.
   */
  readonly dir?: string;
  /**
   * The folders whose files are checked besides the root of Vite, relative to `dir`, in it or out of it: the ones of the
   * libraries of a workspace.
   */
  readonly folders?: readonly string[];
  /**
   * The folders and the files left out of the check, relative to `dir`: the copies a tool writes (`android` of Capacitor),
   * whose old stylesheets would give a value to a name removed since. They are paths, not patterns. The folder of the build,
   * `build` at the top of each folder checked, and at any depth `node_modules`, `dist`, `coverage`, `storybook-static` and the
   * hidden folders always are; `folders` brings back a `build` holding sources. A stylesheet left out is still read when a
   * file of the project imports it.
   */
  readonly exclude?: readonly string[];
};
