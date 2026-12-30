import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preview } from 'vite';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => ({
  preview: vi.fn()
}));

const { PLUGINS, enterApplication, readXaendarConfig } = vi.hoisted(() => ({ PLUGINS: [{ name: 'babel' }, { name: 'xaendar' }], enterApplication: vi.fn(), readXaendarConfig: vi.fn() }));

vi.mock('../../utils/plugins', () => ({
  createPlugins: () => PLUGINS
}));

vi.mock('../../utils/xaendar-config/xaendar-config.utils', () => ({ enterApplication, readXaendarConfig }));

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
import { I18nCommandError } from '../../utils/i18n-tools/i18n-tools.utils';
import { readBuildPlan } from '../../utils/i18n-build/i18n-build.utils';
import { previewCommand } from './preview.command';

const printUrls = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readBuildPlan).mockResolvedValue(undefined);
  readXaendarConfig.mockReturnValue(undefined);
  vi.mocked(preview).mockResolvedValue({ printUrls } as unknown as Awaited<ReturnType<typeof preview>>);
});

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
    const configure = (call: number): unknown[] => {
      const plugin = (vi.mocked(preview).mock.calls[call][0]!.plugins as { configurePreviewServer?: (server: unknown) => void }[]).at(-1)!;
      const use = vi.fn();
      plugin.configurePreviewServer!({ config: { root: '/project', base: '/', build: { outDir: 'dist/client' } }, middlewares: { use } });
      return use.mock.calls.map(([middleware]) => middleware as unknown);
    };

    readXaendarConfig.mockReturnValue(undefined);
    await previewCommand().parseAsync([], { from: 'user' });
    expect(configure(0)).toEqual([]);

    readXaendarConfig.mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    await previewCommand().parseAsync([], { from: 'user' });
    expect(configure(1)).toEqual([expect.any(Function)]);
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
      root: '/project/dist',
      base: 'https://cdn.example.com/app/',
      sourceLocale: 'en',
      locales: ['en', 'it'],
      builds: [{ locale: 'en', base: '/app/en/', outDir: '/project/dist/en/client' }]
    } as unknown as LocaleBuildPlan;

    /**
     * The middlewares the plugin adds to the server of the preview, and the folder it serves.
     */
    function configure(): { middlewares: unknown[], config: unknown } {
      const plugin = (vi.mocked(preview).mock.calls[0][0]!.plugins as unknown as { config: () => unknown, configurePreviewServer: (server: unknown) => void }[]).at(-1)!;
      const use = vi.fn();
      plugin.configurePreviewServer({ config: { root: '/project/src', base: '/app/', build: { outDir: '/project/dist' } }, middlewares: { use } });
      return { middlewares: use.mock.calls.map(([middleware]) => middleware as unknown), config: plugin.config() };
    }

    it('serves the folder holding the languages, each below its prefix, then the pages of a project rendered on the server', async () => {
      vi.mocked(readBuildPlan).mockResolvedValue(plan);
      readXaendarConfig.mockReturnValue({ ssr: { entry: 'src/entry-server' } });

      await previewCommand().parseAsync([], { from: 'user' });

      expect(configure()).toEqual({ middlewares: [expect.any(Function), expect.any(Function)], config: { appType: 'mpa', build: { outDir: '/project/dist' } } });
      expect(printUrls).toHaveBeenCalledOnce();
    });

    it('answers the paths without file of a project of a single page with the page of their language', async () => {
      vi.mocked(readBuildPlan).mockResolvedValue({ ...plan, builds: [{ ...plan.builds[0], outDir: '/project/dist/en' }] });

      await previewCommand().parseAsync([], { from: 'user' });

      expect(configure()).toEqual({ middlewares: [expect.any(Function), expect.any(Function)], config: { appType: 'mpa', build: { outDir: '/project/dist' } } });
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
