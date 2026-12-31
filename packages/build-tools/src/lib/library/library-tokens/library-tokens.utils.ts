import { type DesignToken, listDesignTokens, readFileVariables } from '@xaendar/design-tokens';
import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { build, preprocessCSS, type PreprocessCSSResult, type ResolvedConfig } from 'vite';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { CustomElementsManifest } from '../../types/custom-elements-manifest/custom-elements-manifest.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import type { LibraryTokens } from '../../types/library-tokens.type';
import type { WorkspaceLibrary } from '../../types/workspace-library.type';

/**
 * The stylesheet of the design tokens of a library, at the root of its package.
 */
export const LIBRARY_TOKENS = 'tokens.css';

/**
 * The module of the build compiling the design tokens, which is empty (see {@link compileTokens}).
 */
const TOKENS_MODULE = '\0xaendar-library-tokens';

/**
 * A file a stylesheet names by a path relative to it, after its comments, which name none.
 */
const RELATIVE_URL = /\/\*[^]*?\*\/|\burl\(\s*["']?(?![a-z][a-z\d+.-]*:|\/|#|var\()([^"')\s]+)/gi;

/**
 * Reads the design tokens of a library: its stylesheets put together in their order, with the ones they import, Sass and
 * Less compiled, as the package publishes them.
 *
 * @param library - The library.
 * @returns The tokens, `undefined` when the library lists none.
 * @throws If a stylesheet is missing or does not compile, or names a file by a relative path, which the package does not
 *   hold.
 */
export async function readLibraryTokens({ name, root, tokens }: WorkspaceLibrary): Promise<LibraryTokens | undefined> {
  if (!tokens?.length) {
    return undefined;
  }

  const missing = tokens.find(token => !existsSync(token));
  if (missing) {
    throw new XaendarPluginError(`Cannot find ${missing}, which the tokens of the library ${name} list: write the path of a stylesheet from its folder, as src/tokens.css.`);
  }

  // One stylesheet importing them all: Vite puts the imports left to the browser before the rules
  const entry = tokens.map(token => `@import ${JSON.stringify(`./${posix.relative(root, token)}`)};`).join('\n');
  const { code } = await compileTokens(entry, root).catch(error => {
    throw new XaendarPluginError(`The tokens of the library ${name} do not compile: ${(error as Error).message}`, { cause: error });
  });
  const file = Array.from(code.matchAll(RELATIVE_URL), ([, url]) => url).find(url => url !== undefined);
  if (file) {
    throw new XaendarPluginError(`The tokens of the library ${name} read ${file}, a file its package does not hold: write its content in a data: URL, or an absolute URL.`);
  }

  const css = `${code.trim()}\n`;
  return { css, tokens: listDesignTokens(css) };
}

/**
 * Compiles the stylesheet of the design tokens of a library, inside a build of Vite of a module that is empty.
 *
 * N.B. Deliberate: with the configuration of a build, not one resolved alone. Vite closes at the end of a build the compiler
 * of Sass its configuration started: the one of `sass-embedded`, a process of its own, would stay open, and the command
 * would never end. It runs in production, as the build of the library after it, which finds the NODE_ENV Vite writes in the
 * environment here.
 *
 * @param source - The stylesheet, importing the ones of the library.
 * @param root - The folder of the library, its real path.
 * @returns A promise resolving to the stylesheet compiled.
 * @throws The error of the stylesheet that does not compile, as its compiler gives it.
 */
async function compileTokens(source: string, root: string): Promise<PreprocessCSSResult> {
  let config: ResolvedConfig;
  let compiled!: Promise<PreprocessCSSResult>;
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    build: { write: false, rolldownOptions: { input: TOKENS_MODULE } },
    plugins: [{
      name: 'xaendar:library-tokens',
      configResolved(resolved) {
        config = resolved;
      },
      resolveId: id => id,
      load() {
        compiled = preprocessCSS(source, `${root}/${LIBRARY_TOKENS}`, config);
        // The build waits for it, and ends well even when it fails: the error is the one of the compiler, not the one of the build
        return compiled.then(() => '', () => '');
      }
    }]
  });
  return compiled;
}

/**
 * Adds the design tokens of a library to the `package.json` of its package: the path of their stylesheet, and the
 * stylesheet among the files with side effects, which the bundler of an application importing it keeps.
 *
 * @param packageJson - The `package.json` of the package, changed.
 */
export function addTokensToPackageJson(packageJson: LibraryPackageJson): void {
  (packageJson.exports as Record<string, unknown>)[`./${LIBRARY_TOKENS}`] = `./${LIBRARY_TOKENS}`;
  (packageJson.sideEffects as string[]).push(`./${LIBRARY_TOKENS}`);
}

/**
 * Adds to each element of a Custom Elements Manifest the design tokens its own stylesheets and its template read, beside
 * the custom properties its JSDoc describes (`@cssprop`), which win.
 *
 * @param manifest - The manifest of the library, changed.
 * @param analysis - What the build reads of the sources of the library.
 * @param tokens - The design tokens of the library.
 */
export function addTokensToElements(manifest: CustomElementsManifest, { declarations, base }: LibraryAnalysis, tokens: readonly DesignToken[]): void {
  for (const { path, declarations: elements } of manifest.modules) {
    const module = path.slice(0, -'.js'.length);
    for (const element of elements) {
      const metadata = declarations.get(`${module}#${element.name}`)!;
      const { styleUrls = [], templateUrl } = metadata as { readonly styleUrls?: readonly string[], readonly templateUrl?: string };
      const files = templateUrl === undefined ? styleUrls : [...styleUrls, templateUrl];
      const read = new Set(files.flatMap(file => readUsedNames(`${base}/${posix.join(posix.dirname(module), file)}`)));
      const documented = element.cssProperties ?? [];
      const added = tokens
        .filter(({ name }) => read.has(name) && !documented.some(property => property.name === name))
        .map(({ name, value, description }) => ({ name, default: value, ...(description && { description }) }));
      if (added.length) {
        element.cssProperties = [...documented, ...added];
      }
    }
  }
}

/**
 * Reads the names of the custom properties a file reads.
 *
 * @param path - The path of the file.
 * @returns The names, none for a file that is missing, which the build of the library reports.
 */
function readUsedNames(path: string): string[] {
  return existsSync(path) ? readFileVariables(readFileSync(path, 'utf-8'), path).uses.map(({ name }) => name) : [];
}
