import { existsSync } from 'node:fs';
import { basename, relative } from 'node:path';
import type { HtmlTagDescriptor, Plugin, ResolvedConfig, UserConfig } from 'vite';
import { DesignTokenProject } from '../models/design-token-project/design-token-project.model';
import type { DesignTokensOptions } from '../types/design-tokens-options.type';
import { isInFolder, resolvePosixPath } from '../utils/path/path.utils';
import { STYLESHEET } from '../utils/project-files/project-files.utils';

/**
 * The feature `light-dark()` of Lightning CSS (`Features.LightDark`), a number so that the package installs nothing.
 */
const LIGHT_DARK = 1 << 20;

/**
 * The module importing the stylesheets of the tokens, for the pages Vite reads from no `index.html`. TypeScript takes its name
 * for the one of a stylesheet, which the types of Vite know.
 */
const TOKENS_MODULE = 'virtual:design-tokens.css';

/**
 * The module {@link TOKENS_MODULE} resolves to: a script, so that Vite reads each stylesheet as any other, whatever its
 * language is, and the dev server updates it alone. Written as a file of the root: SvelteKit finds the stylesheets a page of the
 * dev server starts with following the URLs of the modules, which lead to no module when an id holds a `\0`.
 */
const RESOLVED_TOKENS_MODULE = '/__design-tokens.js';

/**
 * How long the check of the dev server waits for the files to settle, in milliseconds: a page loads first.
 */
const QUIET_DELAY = 300;

/**
 * Creates the Vite plugin for the design tokens of a project, whichever framework it is written with:
 *
 * - every page links the stylesheets of the tokens, first in its `<head>`: they are bundled by the build, and updated without
 *   reloading the page by the dev server. A framework writing its pages without an `index.html` (SvelteKit, Astro) imports
 *   them from `virtual:design-tokens.css` in the layout of its pages;
 * - `light-dark()` stays as it is written, so that a `color-scheme` set on any element chooses the colors below it. Rewritten
 *   for older browsers, it would follow only the ones the stylesheets Vite bundles set on the page;
 * - the custom properties of the project are checked (see `getFileWarnings`): the build and the dev server warn about them,
 *   and never fail.
 *
 * @param options - The stylesheets of the tokens, and the folders checked and left out.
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
export function designTokens({ tokens, dir, folders = [], exclude = [] }: DesignTokensOptions): Plugin {
  let project: DesignTokenProject;
  let config: ResolvedConfig;
  let projectDir: string;
  // The root of Vite first
  let checked: string[];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let loaded = false;
  // The dev server checks once a page is asked for: the one of Vitest serves none
  let served = false;
  const reported = new Set<string>();

  /**
   * Tells whether the pages load the tokens, as far as it can be known: Vite links them to a page or reads one of them as a
   * module, or a file of the project imports or links something with the name of one, whichever alias leads to it: another
   * build may be the one reading it. The build of a library has no page, and a dev server with an `index.html` links them once
   * it serves it.
   *
   * @returns `false` when nothing loads them.
   */
  const areLoaded = (): boolean => {
    if (loaded || config.build.lib || (config.command === 'serve' && existsSync(resolvePosixPath(config.root, 'index.html')))) {
      return true;
    }

    const files = new Set(project.tokenFiles);
    const names = new Set([TOKENS_MODULE, ...tokens, ...files].map(getStylesheetName));
    return Array.from(project.paths).some(path => !files.has(path) && project.readFile(path)?.imports.some(imported => names.has(getStylesheetName(imported))));
  };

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
    // `[slug]` and `(group)` are true folders of SvelteKit: only an asterisk tells a pattern
    const patterns = exclude.filter(path => path.includes('*'));
    warnings.push(...patterns.map(path => `Cannot leave out ${path}: exclude takes the paths of folders and files from ${projectDir}, not patterns.`));
    warnings.push(...paths.flatMap(path => {
      const found = project.getWarnings(path, variables);
      // The project keeps no text: only the ones to be corrected are read again, for the place of the warnings
      const text = found.length ? project.readText(path) : undefined;
      // One deleted meanwhile has nothing to correct
      if (text === undefined) {
        return [];
      }

      // The warnings are in the order of the file, whose lines are counted once
      let line = 1;
      let lineStart = 0;
      return found.map(({ span, message }) => {
        for (let end = text.indexOf('\n', lineStart); end >= 0 && end < span.start; end = text.indexOf('\n', lineStart)) {
          line++;
          lineStart = end + 1;
        }

        return `${relative(projectDir, path)}:${line}:${span.start - lineStart + 1}\n${message}`;
      });
    }));
    return areLoaded() ? warnings : [`No page loads the design tokens: Vite links them only to a page it reads from an index.html. Write import '${TOKENS_MODULE}'; in the layout of the pages.`, ...warnings];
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
      project = new DesignTokenProject({ dir: projectDir, tokens, folders: checked, exclude: [...exclude, resolvePosixPath(root, config.build.outDir)] });
      const [missing] = project.missingTokens;
      if (missing) {
        throw new Error(`Cannot find ${missing}, which the design tokens list: write the path of a stylesheet from ${projectDir}, as src/tokens.css, or the one a package installed exports, as @acme/ui/tokens.css.`);
      }
    },
    configureServer(server) {
      // The server watches its root alone: a stylesheet of a package and a library of the workspace are out of it
      const [root, ...others] = checked;
      server.watcher.add([...project.tokenFiles, ...others.filter(folder => !isInFolder(folder, root))]);
      // A framework writing its own pages does not call `transformIndexHtml`. Once a page is written, what it loads is known: a
      // URL with no page tells nothing
      server.middlewares.use((request, response, next) => {
        if (!served && request.headers.accept?.includes('text/html')) {
          response.once('finish', () => {
            if (response.statusCode < 400) {
              served = true;
              schedule();
            }
          });
        }

        next();
      });
    },
    resolveId: {
      filter: { id: /^(?:virtual:design-tokens\.css|\/__design-tokens\.js)$/ },
      handler: () => RESOLVED_TOKENS_MODULE
    },
    load: {
      filter: { id: /^\/__design-tokens\.js$/ },
      handler: () => ({ code: project.tokenFiles.map(file => `import ${JSON.stringify(file)};\n`).join(''), moduleSideEffects: true })
    },
    transform: {
      filter: { id: STYLESHEET },
      handler(_code, id) {
        loaded ||= project.tokenFiles.includes(id.replace(/\?.*$/, ''));
      }
    },
    transformIndexHtml: {
      // Before Vite reads the page: it bundles the stylesheets, or serves them, and writes the base before their URLs
      order: 'pre',
      handler(_html, { server }): HtmlTagDescriptor[] {
        loaded = true;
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

/**
 * Takes the name of a stylesheet out of a path, without what may be left out: its folder, its extension, its query and the
 * underscore of a Sass partial.
 *
 * @param path - The path, as written.
 * @returns The name.
 */
function getStylesheetName(path: string): string {
  return basename(path.replace(/\?[^]*$/, '')).replace(/^_|\.\w+$/g, '');
}
