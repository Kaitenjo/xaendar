import { pwa } from '@xaendar/pwa/vite';
import { resolve } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { createPwaPlugins } from './pwa.utils';

vi.mock('@xaendar/pwa/vite', () => ({ pwa: vi.fn(() => ({ name: 'pwa' })) }));

beforeEach(() => vi.mocked(pwa).mockClear());

it('adds no plugin to a project without a service worker', () => {
  expect([undefined, {}, { pwa: false }].flatMap(createPwaPlugins)).toEqual([]);
  expect(pwa).not.toHaveBeenCalled();
});

it('gives the plugin the options of the project, and what its pages are', () => {
  expect(createPwaPlugins({ pwa: true })).toEqual([{ name: 'pwa' }]);
  createPwaPlugins({ pwa: { offline: 'offline.html', worker: 'src/push.ts' }, ssr: { entry: 'src/entry-server' } });
  createPwaPlugins({ pwa: { pages: 'network' } });
  expect(vi.mocked(pwa).mock.calls).toEqual([
    [{ worker: undefined, pages: undefined }],
    [{ offline: 'offline.html', worker: resolve('src/push.ts'), pages: 'network' }],
    [{ worker: undefined, pages: 'network' }]
  ]);
});
