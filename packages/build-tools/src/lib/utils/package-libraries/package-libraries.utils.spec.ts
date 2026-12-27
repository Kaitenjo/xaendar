import { findPackageLibraries, readLibrary, type PackageLibrary } from '@xaendar/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@xaendar/compiler', async (importOriginal) => ({
  ...await importOriginal<typeof import('@xaendar/compiler')>(),
  findPackageLibraries: vi.fn(),
  readLibrary: vi.fn()
}));

import { clearMetadataRegistry, getLibrarySelectorOwner } from '../../registry/metadata-registry/metadata-registry';
import { resolvePosixPath } from '../path/path.utils';
import { findLibraryBuildLibraries, getPackageLibrariesConfig, registerPackageLibraries } from './package-libraries.utils';

/**
 * A compiled library exporting an entry and a module, defining the given selectors.
 */
const libraryOf = (name: string, selectors: string[]) => ({
  manifest: { name, selectors, exports: { '.': {}, './card/card.xd.component': {} } }
}) as unknown as PackageLibrary;

afterEach(() => {
  clearMetadataRegistry();
  vi.restoreAllMocks();
  vi.mocked(findPackageLibraries).mockReset();
  vi.mocked(readLibrary).mockReset();
});

describe('getPackageLibrariesConfig()', () => {
  it('shares the packages of Xaendar with the libraries, and optimizes every module they export but the packages of Xaendar holding state', () => {
    const packages = ['@xaendar/core', '@xaendar/signals', '@xaendar/common', '@xaendar/internals', '@xaendar/reactivity', '@xaendar/types', '@xaendar/ssr'];

    expect(getPackageLibrariesConfig([libraryOf('@acme/ui', []), libraryOf('charts', [])])).toEqual({
      resolve: { dedupe: packages },
      optimizeDeps: { include: ['@acme/ui', '@acme/ui/card/card.xd.component', 'charts', 'charts/card/card.xd.component'], exclude: ['@xaendar/core', '@xaendar/signals', '@xaendar/reactivity', '@xaendar/ssr'] }
    });
  });
});

describe('registerPackageLibraries()', () => {
  it('registers the selectors of the libraries', () => {
    registerPackageLibraries([libraryOf('@acme/ui', ['ui-card', '@@uiTip'])]);

    expect(getLibrarySelectorOwner('@@uiTip')).toBe('@acme/ui');
  });

  it('describes the selectors two libraries define, which a scope tells apart', () => {
    expect(registerPackageLibraries([libraryOf('@acme/ui', ['ui-card', 'ui-tab']), libraryOf('@other/kit', ['ui-card']), libraryOf('@third/kit', ['ui-tab'])])).toEqual([
      expect.stringContaining('Selector "ui-card" is defined by both @acme/ui and @other/kit'),
      expect.stringContaining('Selector "ui-tab" is defined by both @acme/ui and @third/kit')
    ]);
    expect(registerPackageLibraries([libraryOf('@fresh/ui', ['fresh-card'])])).toBeUndefined();
  });
});

describe('findLibraryBuildLibraries()', () => {
  /**
   * A compiled library at a root.
   */
  const at = (root: string) => ({ root, manifest: { name: root } }) as unknown as PackageLibrary;

  it('finds the libraries the package.json of the library depends on, and the builds of the libraries of the workspace it depends on with theirs, each once', () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/ws');
    const kit = at('/ws/node_modules/@other/kit');
    const ui = at(resolvePosixPath('/ws/dist/ui'));
    const icons = at('/ws/node_modules/@other/icons');
    vi.mocked(findPackageLibraries).mockImplementation(dir => dir === '/ws/libraries/charts' ? [kit] : dir === ui.root ? [kit, icons] : undefined);
    vi.mocked(readLibrary).mockImplementation(root => root === ui.root ? ui : undefined);

    expect(findLibraryBuildLibraries({ name: 'charts', root: '/ws/libraries/charts', entry: '/ws/libraries/charts/src/public-api.ts', ssr: false, customElements: [], dependencies: { '@acme/ui': '/ws/dist/ui', '@acme/plain': 'dist/plain' } })).toEqual([kit, ui, icons]);
    expect(readLibrary).toHaveBeenCalledWith(resolvePosixPath('/ws/dist/plain'));
  });

  it('gives nothing for a library depending on no compiled library', () => {
    expect(findLibraryBuildLibraries({ name: 'charts', root: '/ws/libraries/charts', entry: '/ws/libraries/charts/src/public-api.ts', ssr: false, customElements: [] })).toBeUndefined();
    expect(findPackageLibraries).toHaveBeenCalledExactlyOnceWith('/ws/libraries/charts');
  });
});
