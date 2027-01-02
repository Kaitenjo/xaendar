import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { build, type HtmlTagDescriptor, type Plugin, type ResolvedConfig, type ResolvedEnvironmentOptions, type Rolldown, type UserConfig } from 'vite';
import type { AppManifest } from '../types/app-manifest.type';
import type { BuildFile } from '../types/build-file.type';
import type { PwaOptions } from '../types/pwa-options.type';
import type { WorkerConfig } from '../types/worker-config.type';
import { createMatcher, hash, isHtml, listBuildFiles, listExcludedPages, listFolders, listMissingFiles, listUnusedPatterns } from '../utils/build-files/build-files.utils';
import { checkManifest } from '../utils/manifest-check/manifest-check.utils';
import { patternToRegExp } from '../utils/path-pattern/path-pattern.utils';
import { findWorkerModule } from '../utils/worker-module/worker-module.utils';

/**
 * The module the service worker is bundled from.
 */
const ENTRY = 'virtual:pwa-service-worker';

/**
 * Its name as the filter of the plugin giving its code.
 */
const ENTRY_ID = /^virtual:pwa-service-worker$/;

/**
 * What the modules hold in place of the way to the folder of the build when the `base` is relative, since it depends on where each of them
 * is written.
 */
const ROOT = '__PWA_ROOT__/';

/**
 * Where a project writes the module added to its service worker, relative to the root of Vite.
 */
const WORKER_FILES = ['service-worker.ts', 'service-worker.js', 'src/service-worker.ts', 'src/service-worker.js'];

/**
 * The size of a file worth a warning when every visitor downloads it in advance, in bytes.
 */
const LARGE_FILE = 2_000_000;

/**
 * What `<audio>` and `<video>` play, asking for it in parts.
 */
const MEDIA_FILE = /\.(?:mp[34]|m4[av]|aac|flac|wav|og[agv]|opus|webm|mov)$/i;

/**
 * Creates the Vite plugin making an application installable and usable offline, whichever framework it is written with:
 *
 * - the build writes a service worker storing its files, the ones loaded on demand included, so that the application opens without the
 *   network. A new build downloads again only what changed;
 * - the pages link the web app manifest of the public folder, and the build warns about what keeps browsers from installing it.
 *
 * The page registers the worker with `registerServiceWorker` of `@xaendar/pwa`. The dev server has no service worker: try it with a build
 * and `vite preview`.
 *
 * @param options - What the pages are, and the files stored.
 * @returns The plugin.
 *
 * @example
 * // vite.config.ts
 * import { pwa } from '@xaendar/pwa/vite';
 * import { defineConfig } from 'vite';
 *
 * export default defineConfig({ plugins: [pwa({ serverPaths: ['api/**'] })] });
 */
export function pwa({ pages, offline, serverPaths = [], exclude = [], include = [], lazy = [], worker, manifest: writtenManifest = 'manifest.webmanifest', file = 'service-worker.js', remove = false }: PwaOptions = {}): Plugin {
  const manifest = writtenManifest && toBuildPath(writtenManifest);
  let config: ResolvedConfig;

  /**
   * Finds the module of the project added to the service worker.
   *
   * @returns Its path, `undefined` when there is none.
   */
  const findProjectWorker = (): string | undefined => {
    const [path] = (worker ? [worker] : WORKER_FILES).map(name => resolve(config.root, name)).filter(name => existsSync(name));
    if (worker && !path) {
      throw new Error(`Cannot find ${resolve(config.root, worker)}, the "worker" of the plugin pwa: write its path from ${config.root}, the root of Vite.`);
    }

    return path;
  };

  /**
   * Reads the web app manifest the build copied, warning about what keeps browsers from installing the application.
   *
   * @param dir - The folder of the build.
   */
  const warnManifest = (dir: string): void => {
    if (!manifest) {
      return;
    }

    let problems: string[];
    if (existsSync(join(dir, manifest))) {
      let content: AppManifest;
      try {
        content = JSON.parse(readFileSync(join(dir, manifest), 'utf-8'));
      } catch (error) {
        throw new Error(`Cannot read ${manifest}: ${(error as Error).message}`, { cause: error });
      }

      problems = checkManifest(content, dir, manifest, config.base);
    } else {
      problems = ['it does not exist: write it in the public folder'];
    }

    if (problems.length) {
      config.logger.warn(`[pwa] Browsers will not offer to install the application, because of ${manifest}:\n${problems.map(problem => `  - ${problem}`).join('\n')}`);
    }
  };

  /**
   * Warns about the patterns of an option which find no file to store: the build would be silent, and the files missing offline.
   *
   * @param option - The name of the option.
   * @param patterns - Its patterns.
   * @param dir - The folder of the build.
   * @param shell - Whether the pages of the build are stored.
   */
  const warnUnusedPatterns = (option: 'include' | 'lazy', patterns: readonly string[], dir: string, shell: boolean): void => {
    const unused = listUnusedPatterns(dir, patterns, shell);
    // Of a page of the server, which the pattern does find
    const withoutFiles = listUnusedPatterns(dir, unused, true);
    for (const pattern of unused) {
      const advice = withoutFiles.includes(pattern)
        ? 'write "models/**" for the files of a folder, "**/*.glb" for the ones of a type in any folder.'
        : 'the pages of the server are never stored.';
      config.logger.warn(`[pwa] "${option}" has ${JSON.stringify(pattern)}, which matches no file to store: ${advice}`);
    }
  };

  /**
   * Bundles the service worker, with the module of the project first: a request its listeners answer is theirs.
   *
   * @param projectWorker - The module of the project.
   * @param define - The constants of the build, which the module may read as the pages do.
   * @returns Its code, which reads `__PWA_CONFIG__`.
   */
  const bundleWorker = async (projectWorker: string | undefined, define?: ResolvedConfig['define']): Promise<string> => {
    // Linked only for the files which may be asked for in parts
    const slice = include.length ? ', slice' : '';
    const code = remove
      ? `import { removeServiceWorker } from ${JSON.stringify(findWorkerModule())};\nremoveServiceWorker(self);`
      : `${projectWorker ? `import ${JSON.stringify(projectWorker)};\n` : ''}import { runServiceWorker${slice} } from ${JSON.stringify(findWorkerModule())};\nrunServiceWorker(self, __PWA_CONFIG__${slice});`;
    const result = await build({
      root: config.root,
      configFile: false,
      envDir: config.envDir,
      envPrefix: config.envPrefix,
      define,
      mode: config.mode,
      base: config.base,
      publicDir: false,
      logLevel: 'warn',
      resolve: { alias: config.resolve.alias },
      plugins: [{
        name: 'xaendar-pwa-service-worker',
        resolveId: { filter: { id: ENTRY_ID }, handler: id => id },
        load: { filter: { id: ENTRY_ID }, handler: () => code }
      }],
      build: {
        write: false,
        target: config.build.target,
        minify: config.build.minify,
        // A classic script, which every browser with service workers runs. The name Vite 6 and 7 read too: without it they bundle the page
        rollupOptions: { input: ENTRY, treeshake: { moduleSideEffects: true }, output: { format: 'iife' } }
      }
    }) as Rolldown.RolldownOutput;
    return result.output[0].code;
  };

  return {
    name: 'xaendar-pwa',
    enforce: 'post',
    config({ base }, { command }): UserConfig | undefined {
      // The page registers no worker in development, nor once the application gave it up
      return command === 'build' && !remove ? { define: { __PWA_SERVICE_WORKER__: JSON.stringify(`${resolveBase(base)}${file}`) } } : undefined;
    },
    configResolved(resolved) {
      config = resolved;
    },
    renderChunk(code, { fileName }, { format }) {
      if (!code.includes(ROOT)) {
        return;
      }

      // From the module, since the page may be in a folder; the servers have no `import.meta.url` to start from everywhere
      const url = format === 'es' && isApplication(this.environment.config)
        ? `new URL(${JSON.stringify(`${'../'.repeat(fileName.split('/').length - 1) || './'}${file}`)},import.meta.url).href`
        : JSON.stringify(`./${file}`);
      return { code: code.replaceAll(new RegExp(`(["'\`])${ROOT}.*?\\1`, 'g'), () => url), map: null };
    },
    transformIndexHtml: {
      // Before Vite reads the page: it writes the base before the URL
      order: 'pre',
      handler(html): HtmlTagDescriptor[] {
        const linked = !manifest || !config.publicDir || !existsSync(join(config.publicDir, manifest)) || /<link\b[^>]*\brel=["']?manifest\b/i.test(html);
        return linked ? [] : [{ tag: 'link', attrs: { rel: 'manifest', href: `/${manifest}` }, injectTo: 'head' }];
      }
    },
    buildStart() {
      if (config.command !== 'build' || !isApplication(this.environment.config)) {
        return;
      }

      if (/[\\/]/.test(file)) {
        throw new Error(`The "file" of the plugin pwa is a name, not ${file}: the service worker has to be in the root of the build, since it answers for the pages and the files below its folder.`);
      }

      // The one removing the versions before asks for nothing, and is left where the site had them
      const cdn = remove ? undefined : findCdn(config);
      if (cdn) {
        throw new Error(`The plugin pwa needs the files of the build on the origin of the pages, not on ${cdn}: browsers accept a service worker only from there, and it finds the files next to itself.`);
      }
    },
    writeBundle: {
      // Once the other plugins wrote their files
      order: 'post',
      sequential: true,
      async handler(_, bundle) {
        const { define, build: { outDir } } = this.environment.config;
        if (!isApplication(this.environment.config)) {
          return;
        }

        const dir = resolve(config.root, outDir);
        warnManifest(dir);
        if (remove) {
          writeFileSync(join(dir, file), await bundleWorker(undefined));
          config.logger.info(`[pwa] ${file} removes the service worker of the versions before this one`);
          return;
        }

        // Read here: a plugin may add to them once the configuration is resolved
        const patterns = { exclude: [...exclude, file], include, lazy };
        const stored = listBuildFiles(dir, patterns, true);
        const shell = pages !== 'network' && stored.some(({ path }) => /(?:^|\/)index\.html$/.test(path));
        if (pages === 'shell' && !shell) {
          throw new Error(`The plugin pwa needs an index.html in the build for "pages": "shell", which ${dir} does not have: use "network" for pages the server answers.`);
        }

        if (offline && shell) {
          throw new Error('The "offline" page of the plugin pwa is for the pages of the server ("pages": "network"): the ones of the application open without the network.');
        }

        const offlinePath = offline && toBuildPath(offline);
        // The pages of the server are not stored, since they may hold the data of a user
        const files = shell ? stored : listBuildFiles(dir, patterns, false, offlinePath ? [offlinePath] : []);
        const offlinePage = files.find(({ path }) => path === offlinePath);
        if (offline && !offlinePage) {
          throw new Error(`Cannot find ${offline}, the "offline" page of the plugin pwa, in ${dir}: write it in the public folder.`);
        }

        const advance = files.filter(({ lazy }) => !lazy);
        const later = files.filter(({ lazy }) => lazy);
        const isIncluded = createMatcher(include);
        for (const { path, size } of advance) {
          if (size > LARGE_FILE && !isIncluded(path)) {
            config.logger.warn(`[pwa] Every visitor downloads ${path} in advance (${(size / 1_000_000).toFixed(1)} MB): add it to "lazy" to store it the first time it is used, to "exclude" to leave it to the network, to "include" if the application needs it to open.`);
          }
        }

        const code = await bundleWorker(findProjectWorker(), define);
        const content: Omit<WorkerConfig, 'version'> = {
          files: listHashes(advance),
          lazy: listHashes(later),
          assets: listFolders(files.filter(({ path }) => path in bundle && !isHtml(path))),
          pages: shell ? 'shell' : 'network',
          offline: offlinePage?.url,
          serverPaths: serverPaths.map(patternToRegExp),
          excludedPages: shell ? listExcludedPages(dir, exclude, files) : []
        };
        const version = hash(`${JSON.stringify(content)}${code}`);
        writeFileSync(join(dir, file), `const __PWA_CONFIG__=${JSON.stringify({ version, ...content })};\n${code}`);
        config.logger.info(`[pwa] ${file} stores ${weigh(advance)} for the application to open offline${later.length ? `, and ${weigh(later)} once they are used` : ''}`);
        warnUnusedPatterns('include', include, dir, shell);
        warnUnusedPatterns('lazy', lazy, dir, shell);
        const media = later.map(({ path }) => path).filter(path => MEDIA_FILE.test(path));
        if (media.length) {
          config.logger.info(`[pwa] Stored only if read with fetch(), since <audio> and <video> ask for parts of a file: ${namePaths(media)}. Add them to "include", and not to "lazy", to play them offline`);
        }

        const missing = listMissingFiles(dir, patterns.exclude, files);
        if (missing.length) {
          config.logger.info(`[pwa] Not stored, they need the network: ${namePaths(missing)}. Add them to "include" or "lazy" to have them offline, to "exclude" otherwise`);
        }
      }
    }
  };
}

/**
 * Gives the hashes of some files, as the worker reads them.
 *
 * @param files - The files.
 * @returns The hash of each, by URL.
 */
function listHashes(files: readonly BuildFile[]): Record<string, string> {
  return Object.fromEntries(files.map(({ url, hash }) => [url, hash]));
}

/**
 * Tells how many files there are in a message, and their size.
 *
 * @param files - The files.
 * @returns The number and the size.
 */
function weigh(files: readonly BuildFile[]): string {
  return `${files.length} ${files.length === 1 ? 'file' : 'files'} (${Math.ceil(files.reduce((total, { size }) => total + size, 0) / 1000)} kB)`;
}

/**
 * Names some files in a message, the first five alone when they are more.
 *
 * @param paths - Their paths.
 * @returns The names.
 */
function namePaths(paths: readonly string[]): string {
  return `${paths.slice(0, 5).join(', ')}${paths.length > 5 ? ` and ${paths.length - 5} more` : ''}`;
}

/**
 * Writes the path of a file as the ones of the build, since `/offline.html` and `./offline.html` name it too.
 *
 * @param path - The path, from the public folder.
 * @returns The path without what it starts from.
 */
function toBuildPath(path: string): string {
  return posix.join('/', path).slice(1);
}

/**
 * Tells whether an environment of Vite builds the files a browser loads as an application: a server and a library have no service worker.
 *
 * @param environment - The configuration of the environment.
 * @returns Whether it does.
 */
function isApplication({ consumer, build: { lib } }: ResolvedEnvironmentOptions): boolean {
  return consumer === 'client' && !lib;
}

/**
 * Finds the other origin the pages load the files of the build from: the `base` of the configuration, or where its `renderBuiltUrl` sends
 * the script of a page.
 *
 * @param config - The configuration of the build.
 * @returns A URL there, such as `https://cdn.example.com/` or `//cdn.example.com/`, `undefined` when the files are on the site.
 */
function findCdn({ base, experimental: { renderBuiltUrl } }: ResolvedConfig): string | undefined {
  const script = renderBuiltUrl?.('assets/index.js', { type: 'asset', hostId: 'index.html', hostType: 'html', ssr: false });
  return [base, script].find(url => typeof url === 'string' && /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(url)) as string | undefined;
}

/**
 * Gives the base of the build as Vite resolves it, which it does only after the plugins add their constants.
 *
 * @param base - The `base` of the configuration, a path: the build refuses a URL.
 * @returns The base, ending with `/`: a path from the root of the site, {@link ROOT} for a relative one.
 */
function resolveBase(base = '/'): string {
  if (!base || base === './') {
    return ROOT;
  }

  // Any other relative one is the root for Vite, which warns about it
  const path = base.startsWith('.') ? '/' : base.startsWith('/') ? base : `/${base}`;
  return path.endsWith('/') ? path : `${path}/`;
}
