import type { LibraryWrapper } from './library-wrapper.type';

/**
 * A library of the workspace the project belongs to, which the project imports from its sources: its components are
 * compiled with the ones of the project, with the options of the library.
 */
export type XaendarLibraryOptions = {
  /**
   * The name of the package of the library, which the code and the templates import it by (`@acme/ui`): it leads to
   * its entry, and `@acme/ui/<path>` to the files beside the entry.
   */
  readonly name: string;
  /**
   * The folder of the library, absolute or relative to the directory Vite is launched from.
   */
  readonly root: string;
  /**
   * The module exporting what the library publishes, absolute or relative to its folder. Defaults to
   * `src/public-api.ts`.
   */
  readonly entry?: string;
  /**
   * The secondary entries of the package, by the path of its `exports` they take, starting with `./` (`./testing`),
   * mapped to their module, absolute or relative to the folder of the library, under the folder of the entry
   * (`src/testing/index.ts`): an application imports them by that path (`@acme/ui/testing`), apart from the entry.
   * Defaults to none.
   */
  readonly entries?: Readonly<Record<string, string>>;
  /**
   * Whether the library renders on the server. Without it, `@hydrate`, `@client` and the `ssr` option of
   * `@WebComponent` are errors in its templates and components, and the server renders its components as the ones
   * declaring `ssr: { render: false }`, as an application rendering on the server does with the build of the library.
   * Defaults to `false`.
   */
  readonly ssr?: boolean;
  /**
   * The patterns of the tag names of the custom elements of other libraries its templates use (`sl-*`), in place of
   * the ones of the project. Defaults to none.
   */
  readonly customElements?: readonly string[];
  /**
   * The frameworks its build writes the wrappers of its elements for: typed Angular directives, with the forms of Angular
   * and `[(value)]`, exported by `<library>/angular`, and Vue components, with `v-model`, exported by `<library>/vue`.
   * They import the elements and load the signals themselves. Defaults to none.
   */
  readonly wrappers?: readonly LibraryWrapper[];
  /**
   * The stylesheets of its design tokens, absolute or relative to its folder (`src/tokens.css`), which its build puts
   * together into the `tokens.css` of the package, listing the names in its manifests. Defaults to none.
   */
  readonly tokens?: readonly string[];
  /**
   * Whether its templates warn about the events their elements do not declare, in place of the option of the project
   * (see `XaendarPluginOptions['strictEvents']`). Defaults to the option of the project.
   */
  readonly strictEvents?: boolean;
};
