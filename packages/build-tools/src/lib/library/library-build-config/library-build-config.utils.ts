import type { InlineConfig, Plugin, PluginOption } from 'vite';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import { xaendarPlugin } from '../../plugin/plugin/plugin';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryBuild } from '../../types/library-build.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import type { XaendarPluginOptions } from '../../types/xaendar-plugin-options.type';
import { createPackagesPlugin } from '../library-packages/library-packages.utils';
import { addXaendarPackage } from '../xaendar-packages/xaendar-packages.utils';

/**
 * The extensions of the stylesheets Vite builds as such, its id holding no query.
 */
const STYLESHEET = /\.(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)$/;

/**
 * The browsers the stylesheets of the components are written for, the default ones of Vite: the package holds their text,
 * which the applications using it cannot give prefixes to.
 */
const CSS_TARGET = ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'];

/**
 * Creates the matcher of the imports a library leaves to the application installing it: the Xaendar packages, which the
 * application provides once for every library (their module state is shared), recorded so that the package requires
 * them, and the packages the library depends on, optionally too, by their name or by a path of theirs.
 *
 * @param packageJson - The `package.json` of the library.
 * @param xaendarPackages - The packages of Xaendar the library imports, filled as the builds ask the matcher.
 * @returns Whether an import is left out of the build.
 */
export function createExternalMatcher(packageJson: LibraryPackageJson, xaendarPackages: Set<string>): (id: string) => boolean {
  const names = new Array<string>();
  addNames(names, packageJson.dependencies);
  addNames(names, packageJson.peerDependencies);
  addNames(names, packageJson.optionalDependencies);
  return id => addXaendarPackage(xaendarPackages, id) || names.some(name => id === name || id.startsWith(`${name}/`));
}

/**
 * Creates the configuration of Vite building a library, for the browser or, when it renders on the server, for the
 * server, into the folder `server` of its build: an ES module for its entry, for each module declaring a
 * component or a directive and for the others its entries export from, named after their path (`card/card.xd.component.js`), the code they share in `chunks`.
 * Nothing is minified but the stylesheets, and nothing of the machine building it (the ids of the modules) is written.
 * The build fails on a stylesheet a module imports (see {@link createStylesheetsPlugin}), and on the components of a
 * package the library does not declare, checked once, for the browser (see {@link createPackagesPlugin}).
 *
 * @param library - The library.
 * @param plugins - The plugins running before the Xaendar plugin (Babel).
 * @param analysis - What the build reads of the sources of the library (see `analyzeLibrary`).
 * @param outDir - The folder of the build.
 * @param external - Tells the imports left out of the build (see {@link createExternalMatcher}).
 * @param server - Whether the configuration builds the library for the server.
 * @param moduleChecks - The checks of the modules the builds of the library share (the `moduleChecks` option of the plugin).
 * @returns The configuration.
 */
export function createLibraryBuildConfig(library: LibraryBuild, plugins: readonly PluginOption[] | undefined, analysis: LibraryAnalysis, outDir: string, external: (id: string) => boolean, server: boolean, moduleChecks?: XaendarPluginOptions['moduleChecks']): InlineConfig {
  const allPlugins = new Array<PluginOption>();
  if (plugins?.length) {
    for (let i = 0; i < plugins.length; i++) {
      allPlugins.push(plugins[i]);
    }
  }

  allPlugins.push(...xaendarPlugin({ library, moduleChecks }), createSideEffectsPlugin(analysis.modules), createStylesheetsPlugin(library));
  if (!server) {
    allPlugins.push(createPackagesPlugin(library));
  }

  const config: InlineConfig = {
    configFile: false,
    root: library.root,
    plugins: allPlugins,
    build: {
      outDir: server ? `${outDir}/server` : outDir,
      emptyOutDir: true,
      copyPublicDir: false,
      minify: false,
      cssMinify: true,
      cssTarget: CSS_TARGET,
      target: 'esnext',
      ssr: server,
      lib: { entry: analysis.entries, formats: ['es'] },
      rolldownOptions: {
        external,
        // The declarations hold the comments of the API: the code keeps only the annotations of the bundlers and the licenses
        output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[hash].js', comments: { jsdoc: false } },
        experimental: { attachDebugInfo: 'none' }
      }
    }
  };

  // The packages the library imports and does not declare are part of its build, for the server too
  if (server) {
    config.ssr = { noExternal: true };
  }

  return config;
}

/**
 * Adds the names of some dependencies to a list.
 *
 * @param names - The list.
 * @param dependencies - The dependencies, by name, if any.
 */
function addNames(names: string[], dependencies: Record<string, string> | undefined): void {
  if (dependencies) {
    const keys = Object.keys(dependencies);
    for (let i = 0; i < keys.length; i++) {
      names.push(keys[i]);
    }
  }
}

/**
 * Creates the plugin keeping the modules declaring a component or a directive in the build whatever the `sideEffects` of
 * the `package.json` of the library say: their evaluation defines the component or the directive, and nothing reads
 * what they export.
 *
 * @param modules - The modules declaring a component or a directive, by absolute path.
 * @returns The plugin.
 */
function createSideEffectsPlugin(modules: ReadonlyMap<string, string>): Plugin {
  return {
    name: 'xaendar:library-side-effects',
    transform(code, id) {
      return modules.has(id) ? { code, moduleSideEffects: true } : undefined;
    }
  };
}

/**
 * Creates the plugin failing the build of a library on a stylesheet one of its modules imports (`import './theme.css'`):
 * Vite would write it into the package as a file no module loads, nor `exports` names, and the application would never
 * get it. The styles of a library are the ones of its components, compiled from their `styleUrl`. A stylesheet imported
 * with a query (`?inline`, `?url`) is a value of the module, which the package keeps.
 *
 * N.B. Deliberate: a hook of the build, not a check of the analysis, which reads the files of the program of the library
 * (its specs included), when Vite reads only the modules its entries reach. It fails before Vite empties the folder of
 * the package, which it does once the modules are transformed.
 *
 * @param library - The library.
 * @returns The plugin.
 */
function createStylesheetsPlugin(library: LibraryBuild): Plugin {
  return {
    name: 'xaendar:library-stylesheets',
    transform(_, id) {
      if (STYLESHEET.test(id)) {
        throw new XaendarPluginError(`${id} is imported by a module of ${library.name}: its package would hold the stylesheet without any module loading it. A library shares its styles through the styleUrl of its components`);
      }
    }
  };
}
