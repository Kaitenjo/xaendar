import type { XaendarPluginOptions } from '@xaendar/build-tools';
import { Command } from 'commander';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';
import type { ViteUserConfig } from 'vitest/config';
import type { CacheKeyIdGeneratorContext, VitestPluginContext } from 'vitest/node';
import { startVitest } from 'vitest/node';
import { findModulesDir } from '../../utils/cache-plugin/cache-plugin.utils';
import { runI18nBuild, toRuntimeOptions } from '../../utils/i18n-build/i18n-build.utils';
import { createPlugins } from '../../utils/plugins';
import { enterProject, isWorkspace, readI18nConfig, readXaendarConfig } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Id of the virtual module installing the global `Signal` before any spec.
 */
const SIGNALS_SETUP_ID = 'virtual:xaendar-signals-setup';

/**
 * The code of the virtual setup module: the global `Signal` first, then, for a project rendering on the server, the
 * server DOM in a spec file of the `node` environment, before the spec imports `@xaendar/core` (Vitest evaluates the
 * setup files first), as the entry of the server does: its components extend `HTMLElement` and define themselves in
 * `customElements` when their modules are evaluated. A DOM environment (happy-dom, a browser) has a `document`, whose
 * globals `loadServerDom()` would keep anyway.
 *
 * @param ssr - Whether the project renders on the server.
 * @returns The code of the module.
 */
function createSetupCode(ssr: boolean): string {
  const code = 'import { loadSignals } from \'@xaendar/signals\';\n\nloadSignals();';
  return ssr ? `${code}\nif (typeof document === 'undefined') {\n  (await import('@xaendar/ssr/dom')).loadServerDom();\n}` : code;
}

/**
 * The modules whose compiled code depends on other files: the components, compiled with their template, their
 * stylesheet and the components their template imports, and the virtual modules of the templates and the stylesheets.
 */
const NOT_CACHEABLE_RE = /\.xd\.component\.ts(\?|$)|virtual:xaendar-/;

/**
 * The folder, relative to the project, of the attachments of the specs (the screenshots of the failures in browser
 * mode, the files given to `context.annotate`): Vitest puts them under the root of Vite by default, which is `src`.
 */
const ATTACHMENTS_DIR = '.vitest/attachments';

/**
 * Tells whether a package is installed in a `node_modules` of a directory or of one of its parents, where Node and
 * Vite look for it.
 *
 * @param name - The name of the package.
 * @param fromDir - The directory, absolute.
 * @returns Whether the package is installed.
 */
function isInstalled(name: string, fromDir: string): boolean {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    if (existsSync(resolve(dir, 'node_modules', name, 'package.json'))) {
      return true;
    }

    if (dirname(dir) === dir) {
      return false;
    }
  }
}

/**
 * The dependencies Vite optimizes before the first spec: in browser mode Vite optimizes the dependencies of the setup
 * files before the specs run, crawling them from their modules, and a dependency found late is optimized during the
 * run, reloading the page and failing it. The virtual setup module cannot be crawled, so `@xaendar/signals` and, in a
 * project rendering on the server, `@xaendar/ssr/dom` it imports would be found late; so would `@xaendar/ssr`, which
 * the components compiled with both renders import (see the `transform` hook of `@xaendar/build-tools`) as the modules
 * of their templates compiled for the server do. Each only when it is installed: the repository and its site lead it
 * to its sources, which Vite would optimize into a second copy.
 *
 * @param ssr - Whether the project renders on the server.
 * @returns The `optimizeDeps` of the configuration, or `undefined` when there is nothing to optimize.
 */
function createOptimizeDeps(ssr: boolean): { include: string[] } | undefined {
  const cwd = process.cwd();
  const include = isInstalled('@xaendar/signals', cwd) ? ['@xaendar/signals'] : [];
  if (ssr && isInstalled('@xaendar/ssr', cwd)) {
    include.push('@xaendar/ssr', '@xaendar/ssr/dom');
  }

  return include.length ? { include } : undefined;
}

/**
 * Creates the plugin running the specs as the browser runs the application:
 * - it provides the virtual module that installs the global `Signal`, which the project does not carry as a file:
 *   its `main.ts` does it, and the specs do not run it. The module runs before the setup files of the project; for a
 *   project rendering on the server, it installs the server DOM too in the spec files of the `node` environment, which
 *   render on the server (see `createSetupCode`);
 * - it sets what the project leaves out of its `test` options: happy-dom as the environment, the whole workspace as the
 *   folder of the specs;
 * - it keeps the modules compiled by the Xaendar plugin out of the file system cache of Vitest, which keys a
 *   module by its own content only: a changed template would leave its component compiled with the old one;
 * - in browser mode, it has Vite optimize `@xaendar/signals` (and `@xaendar/ssr` for a project rendering on the
 *   server) before the first spec (see `createOptimizeDeps`), puts the attachments of the specs out of the sources
 *   (see `config`), and keeps the overlay of Vite off the page of the specs (see `configureServer`).
 *
 * @param ssr - Whether the project renders on the server.
 * @param workspace - Whether the project is a workspace, whose libraries have specs out of the root of Vite.
 * @returns The plugin.
 */
function createTestPlugin(ssr: boolean, workspace: boolean): Plugin & { configureVitest(context: VitestPluginContext): void } {
  const resolvedId = `\0${SIGNALS_SETUP_ID}`;
  const setupCode = createSetupCode(ssr);

  return {
    name: 'xaendar:test',
    config(config: ViteUserConfig): ViteUserConfig {
      /*
        Written in the configuration of the project: the options of the command line win over it, so they would replace its own
        setup files and environment, and Vite adds the arrays a hook returns after the ones of the project, whose setup
        files need the signals
      */
      const test = config.test ??= {};
      test.setupFiles = [SIGNALS_SETUP_ID, ...[test.setupFiles ?? []].flat()];
      test.environment ??= 'happy-dom';
      test.attachmentsDir ??= resolve(ATTACHMENTS_DIR);
      if (workspace) {
        test.dir ??= process.cwd();
      }

      return { optimizeDeps: createOptimizeDeps(ssr) };
    },
    resolveId(id) {
      // Vitest resolves the setup files against the root of the project before asking the plugins
      return id.endsWith(SIGNALS_SETUP_ID) ? resolvedId : undefined;
    },
    load(id) {
      // Browser mode fetches the setup file by the path Vitest resolved against the root, never calling resolveId
      return id === resolvedId || id.endsWith(`/${SIGNALS_SETUP_ID}`) ? setupCode : undefined;
    },
    configureServer(server) {
      /*
        The errors the plugins send to the browser, the type errors of the project among them, are printed in the
        terminal too: in browser mode the overlay of Vite showing them would cover the page of the specs, and take
        the clicks of userEvent and of the locators until they time out
      */
      const { hot } = server.environments.client;
      const send = hot.send.bind(hot) as (...args: unknown[]) => void;
      hot.send = ((...args: unknown[]) => (args[0] as { type?: string }).type === 'error' ? undefined : send(...args)) as typeof hot.send;
    },
    configureVitest(context) {
      context.defineCacheKeyGenerator(({ id }: CacheKeyIdGeneratorContext) => NOT_CACHEABLE_RE.test(id) ? false : undefined);
    }
  };
}

/**
 * Reads the `i18n` option of the plugin for the specs: every language in the mode `runtime`, so that a spec changes the one of
 * a component (`setLocale`) and imports `virtual:xaendar-i18n`, with no path for each, which the specs have none of, nor the
 * warnings about the messages without translation, which the build gives; none in the mode `build`, whose specs read the
 * messages of the code.
 *
 * @returns The option.
 */
function readTestOptions(): XaendarPluginOptions['i18n'] {
  const config = readI18nConfig(process.cwd());
  return config?.mode === 'runtime' ? toRuntimeOptions({ ...config, url: 'none', missing: 'ignore' }) : undefined;
}

/**
 * Creates and returns the `test` command (alias `t`).
 *
 * Runs Vitest with the plugins of the project, the ones `start` and `build` use, so that the specs
 * import components as the browser does: in a DOM environment, happy-dom unless `vite.config.ts` names another, with the
 * global `Signal` installed by `loadSignals()` before any spec and any setup file of the project. In a workspace (a
 * library in the `libs` of `xaendar.json`), the specs of its libraries run too: Vitest looks for the specs in the whole
 * workspace, not only under the root of Vite (`src`).
 * A `test.browser` block at the root of the `test` options of `vite.config.ts` runs every spec in a real browser
 * instead (Vitest browser mode), with the same plugins.
 *
 * In a project rendering on the server, a spec file declaring `// @vitest-environment node` renders on the server, with
 * the server DOM and the templates compiled for the server (Vite's server environment), while the classes of the specs
 * of the browser hold both renders (see the `transform` hook of `@xaendar/build-tools`), so that a spec renders a
 * component into HTML and hydrates it.
 *
 * @param runVitest - The function starting Vitest. Vitest does not let its specs mock its own modules,
 *   so the specs of this command pass their own.
 * @returns The configured `test` {@link Command} instance ready to be
 *   added to the root program.
 */
export function testCommand(runVitest: typeof startVitest = startVitest): Command {
  return new Command('test')
    .alias('t')
    .description('Run the tests of the project')
    .action(async () => {
      enterProject();
      const config = readXaendarConfig();
      const plugins = [createTestPlugin(!!config?.ssr, isWorkspace(config)), ...createPlugins(undefined, readTestOptions())];
      // The transformed modules are cached in the node_modules of the project, as the cache of Vite is (see createCachePlugin)
      const options = { fsModuleCachePath: resolve(findModulesDir(process.cwd()), '.vitest-cache') };

      await runI18nBuild(async () => {
        const vitest = await runVitest([], options, { plugins });

        // Vitest keeps running only in watch mode: a single run exits, with the outcome of the tests
        if (!vitest.shouldKeepServer()) {
          await vitest.exit();
        }
      });
    });
}
