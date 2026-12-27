import { existsSync } from 'node:fs';
import { relative } from 'node:path';
import type { HtmlTagDescriptor, Plugin, ResolvedConfig, UserConfig } from 'vite';
import { DesignTokenProject } from '../models/design-token-project/design-token-project.model';
import type { DesignTokensOptions } from '../types/design-tokens-options.type';
import { isInFolder, resolvePosixPath } from '../utils/path/path.utils';

/**
 * The feature `light-dark()` of Lightning CSS (`Features.LightDark`), a number so that the package installs nothing.
 */
const LIGHT_DARK = 1 << 20;

/**
 * How long the check of the dev server waits for the files to settle, in milliseconds: a page loads first.
 */
const QUIET_DELAY = 300;

/**
 * Creates the Vite plugin for the design tokens of a project, whichever framework it is written with:
 *
 * - every page links the stylesheets of the tokens, first in its `<head>`: they are bundled by the build, and updated without
 *   reloading the page by the dev server;
 * - `light-dark()` stays as it is written, so that a `color-scheme` set on any element chooses the colors below it. Rewritten
 *   for older browsers, it would follow only the ones the stylesheets Vite bundles set on the page;
 * - the custom properties of the project are checked (see `getFileWarnings`): the build and the dev server warn about them,
 *   and never fail.
 *
 * @param options - The stylesheets of the tokens.
 * @returns The plugin.
 *
 * @example
 * // vite.config.ts
 * import { defineConfig } from 'vite';
 * import { designTokens } from '@xaendar/design-tokens';
 *
 * export default defineConfig({
 *   plugins: [designTokens({ tokens: ['@acme/ui/tokens.css', 'src/tokens.css'] })]
 * });
 */
export function designTokens({ tokens, dir, folders = [] }: DesignTokensOptions): Plugin {
  let project: DesignTokenProject;
  let config: ResolvedConfig;
  let projectDir: string;
  // The root of Vite first
  let checked: string[];
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The dev server checks once a page is asked for: the one of Vitest serves none
  let served = false;
  const reported = new Set<string>();

  /**
   * Finds what is to be corrected in the files of the root of Vite, and in the ones of the folders the plugin is given.
   *
   * @returns The warnings, each with the place it is about.
   */
  const findWarnings = (): string[] => {
    // Files copied as they are, often of others
    const publicDir = config.publicDir && resolvePosixPath(config.publicDir);
    const paths = Array.from(project.paths).filter(path => checked.some(folder => isInFolder(path, folder)) && !(publicDir && isInFolder(path, publicDir)));
    const { variables } = project;
    const missing = folders.filter((_folder, i) => !existsSync(checked[i + 1]));
    const warnings = missing.map(folder => `Cannot find the folder ${folder}, whose design tokens are to be checked: write its path from ${projectDir}.`);
    warnings.push(...paths.flatMap(path => project.getWarnings(path, variables).map(({ span, message }) => {
      const before = project.readText(path)!.slice(0, span.start).split('\n');
      return `${relative(projectDir, path)}:${before.length}:${before.at(-1)!.length + 1}\n${message}`;
    })));
    return warnings;
  };

  /**
   * Checks the project. A check that fails is a warning too: it stops neither the dev server nor a build.
   *
   * @returns The warnings.
   */
  const check = (): string[] => {
    try {
      return findWarnings();
    } catch (error) {
      return [`The custom properties cannot be checked: ${error}`];
    }
  };

  /**
   * Checks the project once its files settle, reporting what was not reported yet.
   */
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const warnings = check();
      for (const warning of warnings) {
        if (!reported.has(warning)) {
          config.logger.warn(`[design-tokens] ${warning}`, { timestamp: true });
        }
      }

      // A warning solved and back is reported again
      reported.clear();
      warnings.forEach(warning => reported.add(warning));
    }, QUIET_DELAY).unref();
  };

  return {
    name: 'xaendar-design-tokens',
    config(userConfig): UserConfig {
      return { css: { lightningcss: { exclude: (userConfig.css?.lightningcss?.exclude ?? 0) | LIGHT_DARK } } };
    },
    configResolved(resolved) {
      config = resolved;
      const root = resolvePosixPath(config.root);
      projectDir = resolvePosixPath(dir ?? root);
      checked = [root, ...folders.map(folder => resolvePosixPath(projectDir, folder))];
      project = new DesignTokenProject({ dir: projectDir, tokens, folders: checked, exclude: [resolvePosixPath(root, config.build.outDir)] });
      const [missing] = project.missingTokens;
      if (missing) {
        throw new Error(`Cannot find ${missing}, which the design tokens list: write the path of a stylesheet from ${projectDir}, as src/tokens.css, or the one a package installed exports, as @acme/ui/tokens.css.`);
      }
    },
    configureServer(server) {
      // The server watches its root alone: a stylesheet of a package and a library of the workspace are out of it
      const [root, ...others] = checked;
      server.watcher.add([...project.tokenFiles, ...others.filter(folder => !isInFolder(folder, root))]);
    },
    transformIndexHtml: {
      // Before Vite reads the page: it bundles the stylesheets, or serves them, and writes the base before their URLs
      order: 'pre',
      handler(_html, { server }): HtmlTagDescriptor[] {
        if (server) {
          served = true;
          schedule();
        }

        const [root] = checked;
        return project.tokenFiles.map(file => ({
          tag: 'link',
          attrs: { rel: 'stylesheet', href: isInFolder(file, root) ? file.slice(root.replace(/\/$/, '').length) : server ? `/@fs/${file.replace(/^\//, '')}` : file },
          injectTo: 'head-prepend'
        }));
      }
    },
    watchChange(path) {
      project.invalidate(path);
      if (served) {
        schedule();
      }
    },
    buildEnd(error) {
      clearTimeout(timer);
      // The build of the server reads the same files
      if (config.command === 'build' && !error && this.environment.config.consumer === 'client') {
        check().forEach(warning => this.warn(warning));
      }
    }
  };
}
