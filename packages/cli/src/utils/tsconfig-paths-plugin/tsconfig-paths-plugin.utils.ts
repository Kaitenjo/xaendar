import { isAbsolute, posix } from 'node:path';
import type { Plugin } from 'vite';

/**
 * The spec files, as Vitest names them by default.
 */
const SPEC_RE = /\.(?:spec|test)\.[cm]?tsx?(?:\?|$)/;

/**
 * Creates the plugin having Vite follow the `paths` of `tsconfig.json`, as the `@/*` leading to `src` of a new project, unless
 * the configuration says otherwise: the type-check and the editor, which writes them in the imports it adds, follow them, and
 * so does a build, while the dev server and the specs would not find the module.
 *
 * Vite follows them only in the modules `tsconfig.json`, or a project it refers to, holds. Without a `tsconfig.spec.json` that is
 * no project for the specs: what it does not find for one is resolved again as a module next to it would import it.
 *
 * @returns The plugin.
 */
export function createTsconfigPathsPlugin(): Plugin {
  return {
    name: 'xaendar:tsconfig-paths',
    config: config => config.resolve?.tsconfigPaths === undefined ? { resolve: { tsconfigPaths: true } } : undefined,
    // Without `enforce`, asked only for what Vite resolved nowhere
    resolveId(source, importer) {
      return importer && SPEC_RE.test(importer) && !source.startsWith('.') && !isAbsolute(source)
        ? this.resolve(source, posix.join(posix.dirname(importer), 'index.ts'), { skipSelf: true })
        : null;
    }
  };
}
