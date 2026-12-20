import { readFile, writeFile } from 'node:fs/promises';
import { build, resolveConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn()
}));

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

/**
 * The `index.html` of the build of the browser.
 */
const TEMPLATE = '<body><!--xd-ssr--></body>';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(build).mockResolvedValue(undefined as unknown as Awaited<ReturnType<typeof build>>);
  vi.mocked(resolveConfig).mockResolvedValue({ root: resolve('src'), build: { outDir: '../dist/client' } } as Awaited<ReturnType<typeof resolveConfig>>);
  vi.mocked(readFile).mockResolvedValue(Buffer.from(TEMPLATE));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('buildProject()', () => {
  it('runs a vite build with the shared plugins', async () => {
    expect(await buildProject()).toBeUndefined();

    expect(build).toHaveBeenCalledTimes(1);
    expect(build).toHaveBeenCalledWith({ plugins: PLUGINS });
    // Without rendering on the server, no template is copied
    expect(readFile).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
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

  it('copies the index.html of the build of the browser into the build of the server once built, which empties its folder', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server', outDir: 'build/server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);

    await buildProject();

    expect(readFile).toHaveBeenCalledWith(resolve('dist/client/index.html'));
    expect(writeFile).toHaveBeenCalledWith(resolve('build/server/index.html'), Buffer.from(TEMPLATE));
    expect(vi.mocked(writeFile).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(build).mock.invocationCallOrder[1]);
  });

  it('exits once built when the build of the browser holds no index.html, which the server reads as the template of its pages', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);
    vi.mocked(readFile).mockRejectedValue(Object.assign(new Error('ENOENT: no such file or directory'), { code: 'ENOENT' }));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(buildProject()).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  ${resolve('dist/client/index.html')} is missing: the server reads it as the template of its pages.`);
    expect(build).toHaveBeenCalledTimes(2);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('throws any other failure reading the index.html of the build of the browser', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);
    const refused = Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
    vi.mocked(readFile).mockRejectedValue(refused);

    await expect(buildProject()).rejects.toBe(refused);
    expect(writeFile).not.toHaveBeenCalled();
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
