import { build } from 'vite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => ({
  build: vi.fn()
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
