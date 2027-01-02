import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { preview } from 'vite';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => ({
  preview: vi.fn()
}));

const { PLUGINS, enterApplication, readXaendarConfig, resolveSsrPaths } = vi.hoisted(() => ({
  PLUGINS: [{ name: 'babel' }, { name: 'xaendar' }],
  enterApplication: vi.fn(),
  readXaendarConfig: vi.fn(),
  resolveSsrPaths: vi.fn()
}));

vi.mock('../../utils/plugins', () => ({
  createPlugins: () => PLUGINS
}));

vi.mock('../../utils/xaendar-config/xaendar-config.utils', () => ({ enterApplication, readXaendarConfig, resolveSsrPaths }));

vi.mock('../../utils/i18n-build/i18n-build.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../../utils/i18n-build/i18n-build.utils')>(),
  readBuildPlan: vi.fn()
}));

/**
 * The plugin setting how the paths without a file are answered, called as Vite calls it.
 */
function appTypeOf(call: number): unknown {
  const plugins = vi.mocked(preview).mock.calls[call][0]!.plugins as { name: string, enforce?: string, config?: () => unknown }[];
  expect(plugins.slice(0, -1)).toEqual(PLUGINS);
  expect(plugins.at(-1)).toMatchObject({ name: 'xd-preview', enforce: 'post' });
  return plugins.at(-1)!.config!();
}

import type { LocaleBuildPlan } from '../../types/locale-build-plan.type';
import type { RuntimeBuildPlan } from '../../types/runtime-build-plan.type';
import { I18nCommandError } from '../../utils/i18n-tools/i18n-tools.utils';
import { readBuildPlan } from '../../utils/i18n-build/i18n-build.utils';
import { previewCommand } from './preview.command';

const printUrls = vi.fn();

/**
 * The builds of the server: `prerendered` holds what `xd prerender` writes, `built` what `xd build` alone does.
 */
const servers = mkdtempSync(join(tmpdir(), 'xaendar-preview-server-'));
const prerendered = join(servers, 'prerendered');
const built = join(servers, 'built');
mkdirSync(prerendered);
mkdirSync(built);
writeFileSync(join(prerendered, 'prerendered.json'), '{}');

/**
 * A project whose build of the browser, in `dist`, holds a page.
 */
const project = mkdtempSync(join(tmpdir(), 'xaendar-preview-project-'));
mkdirSync(join(project, 'dist', 'en'), { recursive: true });
writeFileSync(join(project, 'dist', 'en', 'index.html'), '');

afterAll(() => {
  rmSync(servers, { recursive: true, force: true });
  rmSync(project, { recursive: true, force: true });
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readBuildPlan).mockResolvedValue(undefined);
  readXaendarConfig.mockReturnValue(undefined);
  resolveSsrPaths.mockReturnValue({ entry: 'src/entry-server', outDir: prerendered });
  vi.mocked(preview).mockResolvedValue({ printUrls } as unknown as Awaited<ReturnType<typeof preview>>);
});

/**
 * The plugin of the command given to the last preview.
 */
function lastPlugin(): { config: () => unknown, configurePreviewServer: (server: unknown) => void } {
  return (vi.mocked(preview).mock.lastCall![0]!.plugins as unknown as ReturnType<typeof lastPlugin>[]).at(-1)!;
}

/**
 * The middlewares {@link lastPlugin} adds to the server of a preview with the configuration given.
 */
function configureServer(config: { readonly root: string, readonly base: string, readonly build: { readonly outDir: string } }): unknown[] {
  const use = vi.fn();
  lastPlugin().configurePreviewServer({ config, middlewares: { use } });
  return use.mock.calls.map(([middleware]) => middleware as unknown);
}

describe('previewCommand()', () => {
  it('registers the "preview" command', () => {
    expect(previewCommand().name()).toBe('preview');
  });

  it('serves the build of the project with the shared plugins, from its folder, printing its addresses', async () => {
    await previewCommand().parseAsync([], { from: 'user' });

    expect(enterApplication).toHaveBeenCalledExactlyOnceWith('preview');
    expect(preview).toHaveBeenCalledExactlyOnceWith({ plugins: expect.any(Array), preview: {} });
    expect(appTypeOf(0)).toEqual({ appType: 'spa' });
    expect(printUrls).toHaveBeenCalledTimes(1);
  });

  it('serves a project rendered on the server as its prerendered pages, one per folder', async () => {
    readXaendarConfig.mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    await previewCommand().parseAsync([], { from: 'user' });

    expect(appTypeOf(0)).toEqual({ appType: 'mpa' });
  });

  it('gives the pages of such a project as a static host does, and adds nothing to any other', async () => {
    readXaendarConfig.mockReturnValue(undefined);
    await previewCommand().parseAsync([], { from: 'user' });
    expect(configureServer({ root: project, base: '/', build: { outDir: 'dist' } })).toEqual([]);

    readXaendarConfig.mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    await previewCommand().parseAsync([], { from: 'user' });
    expect(configureServer({ root: project, base: '/', build: { outDir: 'dist' } })).toEqual([expect.any(Function)]);
  });

  describe('of a project rendered on the server that xd prerender wrote no page of', () => {
    const MESSAGE = '✖  The build holds no page to serve: run xd build before xd preview, or xd prerender in a project with ssr, whose npm run serve renders each page on request.';

    beforeEach(() => {
      readXaendarConfig.mockReturnValue({ ssr: { entry: 'src/entry-server' } });
      resolveSsrPaths.mockReturnValue({ entry: 'src/entry-server', outDir: built });
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    /**
     * The plan of a project with a build for each language, whose builds of the server are in the folders given.
     */
    function planOf(folders: Readonly<Record<string, string>>): LocaleBuildPlan {
      const builds = Object.entries(folders).map(([locale, serverOutDir]) => ({ locale, outDir: join(servers, locale, 'client'), serverOutDir }));
      return { root: servers, base: '/app/', sourceLocale: 'en', locales: Object.keys(folders), builds } as unknown as LocaleBuildPlan;
    }

    it.each([
      ['without i18n', undefined],
      ['with a build holding every language', { mode: 'runtime', url: 'none' } as unknown as RuntimeBuildPlan],
      ['with a build for each language', planOf({ en: built, it: built })]
    ])('asks for xd prerender instead of serving a build without pages, %s', async (_name, plan) => {
      vi.mocked(readBuildPlan).mockResolvedValue(plan);

      await expect(previewCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');

      expect(console.error).toHaveBeenCalledExactlyOnceWith(MESSAGE);
      expect(process.exit).toHaveBeenCalledExactlyOnceWith(1);
      expect(preview).not.toHaveBeenCalled();
    });

    it('serves the languages prerendered, and the pages of a project prerendering some, warning of the root pages missing', async () => {
      const warningOf = (path: string): string => `⚠  The page of ${path} is not prerendered: it answers 404 here, as on a static host. Have xd prerender write it, or run npm run serve to render it on request.`;
      mkdirSync(join(servers, 'en', 'client', 'about'), { recursive: true });
      mkdirSync(join(servers, 'it', 'client'), { recursive: true });
      writeFileSync(join(servers, 'en', 'client', 'about', 'index.html'), '');
      writeFileSync(join(servers, 'it', 'client', 'index.html'), '');

      vi.mocked(readBuildPlan).mockResolvedValue(planOf({ en: built, it: prerendered }));
      await previewCommand().parseAsync([], { from: 'user' });
      configureServer({ root: servers, base: '/app/', build: { outDir: '.' } });
      expect(console.warn).toHaveBeenCalledExactlyOnceWith(warningOf('/app/en/'));

      vi.mocked(readBuildPlan).mockResolvedValue(undefined);
      resolveSsrPaths.mockReturnValue({ entry: 'src/entry-server', outDir: prerendered });
      await previewCommand().parseAsync([], { from: 'user' });
      configureServer({ root: servers, base: '/', build: { outDir: 'en/client' } });
      expect(console.warn).toHaveBeenLastCalledWith(warningOf('/'));
      configureServer({ root: servers, base: '/', build: { outDir: 'it/client' } });
      expect(console.warn).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['_redirects', '_redirects', '/legacy /about 301\n/ /en 302\n'],
      ['json', 'redirects.json', JSON.stringify([{ from: '/', to: '/en', status: 302 }], null, 2)]
    ])('says nothing of a root page the host redirects, with the redirects in %s', async (redirects, file, content) => {
      const folder = join(servers, file, 'client');
      mkdirSync(join(folder, 'en'), { recursive: true });
      writeFileSync(join(folder, 'en', 'index.html'), '');
      vi.mocked(readBuildPlan).mockResolvedValue(undefined);
      readXaendarConfig.mockReturnValue({ ssr: { entry: 'src/entry-server', redirects } });
      resolveSsrPaths.mockReturnValue({ entry: 'src/entry-server', outDir: prerendered });

      await previewCommand().parseAsync([], { from: 'user' });
      configureServer({ root: folder, base: '/', build: { outDir: '.' } });
      expect(console.warn).toHaveBeenCalledOnce();

      writeFileSync(join(folder, file), content);
      configureServer({ root: folder, base: '/', build: { outDir: '.' } });
      expect(console.warn).toHaveBeenCalledOnce();
    });
  });

  it.each([
    ['never built', 'missing', []],
    ['whose folder holds its libraries alone', 'libraries', ['ui/public-api.js', 'ui/README.md']]
  ])('exits asking for xd build in a project %s', async (_name, folder, files) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    for (const file of files) {
      mkdirSync(dirname(join(project, folder, file)), { recursive: true });
      writeFileSync(join(project, folder, file), '');
    }

    await previewCommand().parseAsync([], { from: 'user' });

    expect(() => configureServer({ root: project, base: '/', build: { outDir: folder } })).toThrow('process.exit called');
    expect(error).toHaveBeenCalledExactlyOnceWith('✖  The build holds no page to serve: run xd build before xd preview, or xd prerender in a project with ssr, whose npm run serve renders each page on request.');
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    error.mockRestore();
    exit.mockRestore();
  });

  it('listens on the port given, and on no other', async () => {
    await previewCommand().parseAsync(['--port', '8080'], { from: 'user' });

    expect(preview).toHaveBeenCalledExactlyOnceWith({ plugins: expect.any(Array), preview: { port: 8080, strictPort: true } });
  });

  it('refuses what is no port', async () => {
    for (const value of ['x', '0', '70000', '80.5']) {
      const command = previewCommand().exitOverride().configureOutput({ writeErr: () => undefined });
      await expect(command.parseAsync(['-p', value], { from: 'user' })).rejects.toThrow('Give a port, from 1 to 65535.');
    }

    expect(preview).not.toHaveBeenCalled();
  });

  describe('of a project with i18n', () => {
    const plan = {
      root: join(project, 'dist'),
      base: 'https://cdn.example.com/app/',
      sourceLocale: 'en',
      locales: ['en', 'it'],
      builds: [{ locale: 'en', base: '/app/en/', outDir: '/project/dist/en/client', serverOutDir: prerendered }]
    } as unknown as LocaleBuildPlan;

    /**
     * The middlewares the plugin adds to the server of the preview, and the folder it serves.
     */
    function configure(): { middlewares: unknown[], config: unknown } {
      const middlewares = configureServer({ root: join(project, 'src'), base: '/app/', build: { outDir: join(project, 'dist') } });
      return { middlewares, config: lastPlugin().config() };
    }

    it('serves the folder holding the languages, each below its prefix, then the pages of a project rendered on the server', async () => {
      vi.mocked(readBuildPlan).mockResolvedValue(plan);
      readXaendarConfig.mockReturnValue({ ssr: { entry: 'src/entry-server' } });

      await previewCommand().parseAsync([], { from: 'user' });

      expect(configure()).toEqual({ middlewares: [expect.any(Function), expect.any(Function)], config: { appType: 'mpa', build: { outDir: join(project, 'dist') } } });
      expect(printUrls).toHaveBeenCalledOnce();
    });

    it('answers the paths without file of a project of a single page with the page of their language', async () => {
      vi.mocked(readBuildPlan).mockResolvedValue({ ...plan, builds: [{ ...plan.builds[0], outDir: '/project/dist/en' }] });

      await previewCommand().parseAsync([], { from: 'user' });

      expect(configure()).toEqual({ middlewares: [expect.any(Function), expect.any(Function)], config: { appType: 'mpa', build: { outDir: join(project, 'dist') } } });
    });

    describe('in the mode runtime', () => {
      const root = mkdtempSync(join(tmpdir(), 'xaendar-preview-'));
      const runtime = { mode: 'runtime', url: 'prefix', root, clientDir: join(root, 'client'), base: '/app/', sourceLocale: 'en', locales: ['en', 'it'], i18n: { locale: 'en' } } as const;

      afterAll(() => rmSync(root, { recursive: true, force: true }));

      it('serves the build of the browser, each language below its prefix and the files they share', async () => {
        mkdirSync(join(root, 'client', 'assets'), { recursive: true });
        writeFileSync(join(root, 'client', 'assets', 'app.js'), 'js');
        vi.mocked(readBuildPlan).mockResolvedValue(runtime);

        await previewCommand().parseAsync([], { from: 'user' });

        const { middlewares, config } = configure();
        expect(config).toEqual({ appType: 'mpa', build: { outDir: join(root, 'client') } });
        const [serve] = middlewares as ((request: unknown, response: unknown, next: () => void) => void)[];
        const request = { url: '/app/it/about', method: 'GET', headers: {} };
        const next = vi.fn();
        serve(request, {}, next);
        // A project of a single page: the path without file is the page of its language
        expect(request.url).toBe('/app/it/index.html');
        serve({ url: '/app/assets/app.js', method: 'GET', headers: {} }, {}, next);
        expect(next).toHaveBeenCalledTimes(2);
      });

      it('serves the languages sharing their URLs as a project without i18n', async () => {
        vi.mocked(readBuildPlan).mockResolvedValue({ ...runtime, url: 'none' });

        await previewCommand().parseAsync([], { from: 'user' });

        expect(configure()).toEqual({ middlewares: [], config: { appType: 'spa' } });
      });
    });

    it('prints what the user can fix as the error of the command', async () => {
      vi.mocked(readBuildPlan).mockRejectedValue(new I18nCommandError('no catalog'));
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      await previewCommand().parseAsync([], { from: 'user' });

      expect(error).toHaveBeenCalledWith('✖  no catalog');
      expect(preview).not.toHaveBeenCalled();
      process.exitCode = undefined;
    });
  });
});
