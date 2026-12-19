import { preview } from 'vite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => ({
  preview: vi.fn()
}));

const { PLUGINS, enterProject, readXaendarConfig } = vi.hoisted(() => ({ PLUGINS: [{ name: 'babel' }, { name: 'xaendar' }], enterProject: vi.fn(), readXaendarConfig: vi.fn() }));

vi.mock('../../utils/plugins', () => ({
  createPlugins: () => PLUGINS
}));

vi.mock('../../utils/xaendar-config/xaendar-config.utils', () => ({ enterProject, readXaendarConfig }));

/**
 * The plugin setting how the paths without a file are answered, called as Vite calls it.
 */
function appTypeOf(call: number): unknown {
  const plugins = vi.mocked(preview).mock.calls[call][0]!.plugins as { name: string, enforce?: string, config?: () => unknown }[];
  expect(plugins.slice(0, -1)).toEqual(PLUGINS);
  expect(plugins.at(-1)).toMatchObject({ name: 'xd-preview', enforce: 'post' });
  return plugins.at(-1)!.config!();
}

import { previewCommand } from './preview.command';

const printUrls = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(preview).mockResolvedValue({ printUrls } as unknown as Awaited<ReturnType<typeof preview>>);
});

describe('previewCommand()', () => {
  it('registers the "preview" command', () => {
    expect(previewCommand().name()).toBe('preview');
  });

  it('serves the build of the project with the shared plugins, from its folder, printing its addresses', async () => {
    await previewCommand().parseAsync([], { from: 'user' });

    expect(enterProject).toHaveBeenCalledTimes(1);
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
      plugin.configurePreviewServer!({ config: { root: '/project', build: { outDir: 'dist/client' } }, middlewares: { use } });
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
});
