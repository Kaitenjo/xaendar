import type { Entry } from '../../../types/entry.type';
import type { XaendarSsrConfig } from '../../../types/xaendar-ssr-config.type';

/**
 * What a new project differs in, between rendering its pages in the browser only and rendering them on the server too,
 * with a router or without: chosen once by `xd new`, and read by the templates of its files.
 */
export type ProjectRendering = {
  /**
   * The folder the application of the browser is built into, relative to the root of Vite (`src`).
   */
  readonly outDir: string;
  /**
   * Generates the content of the body of `index.html`: the root component, or the comment the server replaces with
   * the page it renders.
   *
   * @param componentName - The selector of the root component.
   * @returns The HTML of the body.
   */
  readonly body: (componentName: string) => string;
  /**
   * The scripts of `package.json` besides the ones of every project.
   */
  readonly scripts?: Readonly<Record<string, string>>;
  /**
   * The Xaendar packages the application depends on besides the ones of every project, at the version of the CLI.
   */
  readonly packages?: readonly string[];
  /**
   * The development dependencies besides the ones of every project, with their version.
   */
  readonly devDependencies?: Readonly<Record<string, string>>;
  /**
   * The rendering on the server `xaendar.json` declares.
   */
  readonly ssr?: XaendarSsrConfig;
  /**
   * The tags `xaendar.json` declares in `customElements`: the elements the templates of the project render that are
   * no Xaendar component, as the outlet of the router.
   */
  readonly customElements?: readonly string[];
  /**
   * The compiler options of `tsconfig.json` besides the ones of every project, by name, with the value they get in
   * the JSON (`{ types: ['node'] }` for the types of Node the server needs).
   */
  readonly compilerOptions?: Readonly<Record<string, unknown>>;
  /**
   * The files TypeScript checks besides the ones of `src`, relative to the root of the project (`server.ts`).
   */
  readonly include?: readonly string[];
  /**
   * Generates the files of the root of the project besides the ones of every project.
   *
   * @param componentName - The selector of the root component.
   * @returns The files.
   */
  readonly rootFiles?: (componentName: string) => Entry[];
  /**
   * Generates the files of `src` besides the ones of every project.
   *
   * @param componentName - The selector of the root component.
   * @returns The files.
   */
  readonly sourceFiles?: (componentName: string) => Entry[];
  /**
   * Generates the content of `src/bootstrap.ts` when it does more than importing the root component: a project with
   * a router starts it there.
   *
   * @param componentName - The selector of the root component.
   * @returns The source of `bootstrap.ts`.
   */
  readonly bootstrap?: (componentName: string) => string;
  /**
   * Generates the template of the root component when it is not the one of every generated component: the one of a
   * project with a router holds the outlet of its pages.
   *
   * @param componentName - The selector of the root component.
   * @returns The HTML template.
   */
  readonly rootTemplate?: (componentName: string) => string;
};
