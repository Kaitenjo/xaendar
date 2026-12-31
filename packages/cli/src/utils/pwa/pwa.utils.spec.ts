import { pwa } from '@xaendar/pwa/vite';
import { resolve } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { createPwaPlugins } from './pwa.utils';

vi.mock('@xaendar/pwa/vite', () => ({ pwa: vi.fn(() => ({ name: 'pwa' })) }));

beforeEach(() => vi.mocked(pwa).mockClear());

it('adds no plugin to a project without a service worker', () => {
  expect([undefined, {}, { pwa: false }].flatMap(config => createPwaPlugins(config))).toEqual([]);
  expect(pwa).not.toHaveBeenCalled();
});

it('gives the plugin the options of the project, and what its pages are', () => {
  expect(createPwaPlugins({ pwa: true })[1]).toEqual({ name: 'pwa' });
  createPwaPlugins({ pwa: { offline: 'offline.html', worker: 'src/push.ts' }, ssr: { entry: 'src/entry-server' } });
  createPwaPlugins({ pwa: { pages: 'network' } });
  expect(vi.mocked(pwa).mock.calls).toEqual([
    [{ exclude: [], worker: undefined, pages: undefined }],
    [{ exclude: [], offline: 'offline.html', worker: resolve('src/push.ts'), pages: 'network' }],
    [{ exclude: [], worker: undefined, pages: 'network' }]
  ]);
});

it('leaves out of the service worker the packages of the libraries the folder of the application holds', () => {
  const [plugin] = createPwaPlugins({ pwa: { exclude: ['docs/**'] } }, ['dist/ui', 'dist/packages/forms', 'packages/grid', 'dist'].map(folder => resolve(folder)));
  (plugin.configResolved as unknown as (config: { root: string, build: { outDir: string } }) => void)({ root: resolve('src'), build: { outDir: '../dist' } });

  expect(vi.mocked(pwa).mock.lastCall![0]!.exclude).toEqual(['docs/**', 'ui/**', 'packages/forms/**']);
});
