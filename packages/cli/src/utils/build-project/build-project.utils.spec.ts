import { build, resolveConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => ({
  build: vi.fn(),
  resolveConfig: vi.fn()
}));

const { PLUGINS } = vi.hoisted(() => ({ PLUGINS: [{ name: 'babel' }, { name: 'xaendar' }] }));

vi.mock('../plugins', () => ({
  createPlugins: () => PLUGINS
}));

vi.mock('../xaendar-config/xaendar-config.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../xaendar-config/xaendar-config.utils')>(),
  readXaendarConfig: vi.fn()
}));

import { resolve } from 'node:path';
import { readXaendarConfig } from '../xaendar-config/xaendar-config.utils';
import { buildProject } from './build-project.utils';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(build).mockResolvedValue(undefined as unknown as Awaited<ReturnType<typeof build>>);
  vi.mocked(resolveConfig).mockResolvedValue({ root: resolve('src'), build: { outDir: '../dist/client' } } as Awaited<ReturnType<typeof resolveConfig>>);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('buildProject()', () => {
  it('runs a vite build with the shared plugins', async () => {
    expect(await buildProject()).toBeUndefined();

    expect(build).toHaveBeenCalledTimes(1);
    expect(build).toHaveBeenCalledWith({ plugins: PLUGINS });
  });

  it('builds the entry for the server too when the project renders on the server, giving the file Vite wrote', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValueOnce(undefined as unknown as Awaited<ReturnType<typeof build>>).mockResolvedValueOnce({
      output: [{ type: 'asset', fileName: 'a.css' }, { type: 'chunk', isEntry: false, fileName: 'chunk.mjs' }, { type: 'chunk', isEntry: true, fileName: 'entry-server.mjs' }]
    } as unknown as Awaited<ReturnType<typeof build>>);

    expect(await buildProject()).toBe(resolve('dist/server/entry-server.mjs'));
    expect(build).toHaveBeenCalledTimes(2);
    expect(build).toHaveBeenNthCalledWith(1, { plugins: PLUGINS });
    expect(build).toHaveBeenNthCalledWith(2, {
      plugins: PLUGINS,
      build: { ssr: resolve('src/entry-server'), outDir: resolve('dist/server'), emptyOutDir: true, copyPublicDir: false, watch: null }
    });
  });

  it.each(['dist', 'dist/client', '.'])('exits, building nothing, when the folder of the build of the server %s holds the one of the browser', async (outDir) => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server', outDir } });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(buildProject()).rejects.toThrow('process.exit called');
    expect(resolveConfig).toHaveBeenCalledWith({}, 'build', 'production');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  The folder of the build of the server, ${resolve(outDir)}, holds the one of the browser, ${resolve('dist/client')}, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`);
    expect(build).not.toHaveBeenCalled();
  });

  it.each(['dist/server', 'dist/client/server', '../dist'])('builds the server into %s, a folder apart from the browser one or inside it', async (outDir) => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server', outDir } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);

    await buildProject();

    expect(build).toHaveBeenCalledTimes(2);
  });

  it('finds the entry of the server among several outputs, none without one', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValueOnce(undefined as unknown as Awaited<ReturnType<typeof build>>).mockResolvedValueOnce([
      { output: [{ type: 'chunk', isEntry: false, fileName: 'chunk.js' }] },
      { output: [{ type: 'chunk', isEntry: true, fileName: 'entry-server.js' }] }
    ] as unknown as Awaited<ReturnType<typeof build>>);
    expect(await buildProject()).toBe(resolve('dist/server/entry-server.js'));

    vi.mocked(build).mockResolvedValueOnce(undefined as unknown as Awaited<ReturnType<typeof build>>).mockResolvedValueOnce({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);
    expect(await buildProject()).toBeUndefined();
  });
});
