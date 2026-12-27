/**
 * A library of a workspace, as the `libs` of its `xaendar.json` declares it, keyed by the name of its package
 * (`"libs": { "@acme/ui": { "root": "libraries/ui" } }`).
 */
export type XaendarLibraryConfig = {
  /**
   * The folder of the library, relative to the workspace (`libraries/ui`).
   */
  root: string;
  /**
   * The module exporting what the library publishes, relative to the folder of the library. Defaults to
   * `src/public-api.ts`.
   */
  entry?: string;
  /**
   * The secondary entries of its package, by the path of its `exports` they take, starting with `./`, mapped to their
   * module, relative to the folder of the library (`"./testing": "src/testing/index.ts"`), under the folder of the
   * entry. Defaults to none.
   */
  entries?: Record<string, string>;
  /**
   * The folder the build of the library is written to, relative to the workspace. Defaults to `dist/<folder>`.
   * The build empties it first, so it is a folder of its own: neither the one of another library nor one holding it.
   */
  outDir?: string;
  /**
   * Whether the build of the library compiles its components for the server too, so that the applications rendering
   * their pages there render them. Without it, `@hydrate`, `@client` and the `ssr` option of `@WebComponent` are
   * errors in its templates and components. Defaults to `false`.
   */
  ssr?: boolean;
  /**
   * The patterns of the tag names of the custom elements of other libraries its templates use (`sl-*`).
   */
  customElements?: string[];
  /**
   * Whether its templates warn about the events their elements do not declare. Defaults to the one of the workspace.
   */
  strictEvents?: boolean;
  /**
   * The frameworks its build writes the wrappers of its elements for (`["angular", "vue"]`): Angular directives, exported
   * by `<library>/angular`, and Vue components, exported by `<library>/vue`. Defaults to none.
   */
  wrappers?: ('angular' | 'vue')[];
  /**
   * The stylesheets of its design tokens, relative to its folder (`["src/tokens.css"]`): its build publishes them as
   * `<library>/tokens.css`, which an application lists in its `tokens`. Defaults to none.
   */
  tokens?: string[];
};
