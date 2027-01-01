import type { Plugin } from 'vite';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../plugin/plugin/plugin', () => ({
  xaendarPlugin: vi.fn((options: unknown) => [{ name: 'xaendar:source' }, { name: 'xaendar', options }])
}));

import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import { xaendarPlugin } from '../../plugin/plugin/plugin';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import { createExternalMatcher, createLibraryBuildConfig } from './library-build-config.utils';

/**
 * A library of the workspace, resolved.
 */
const LIBRARY = { name: '@acme/ui', root: '/ws/libraries/ui', entry: '/ws/libraries/ui/src/public-api.ts', ssr: true, customElements: [] };

/**
 * What the build reads of the sources of the library.
 */
const ANALYSIS = {
  base: '/ws/libraries/ui/src',
  entry: 'public-api',
  entries: { 'public-api': '/ws/libraries/ui/src/public-api.ts', 'card/card.xd.component': '/ws/libraries/ui/src/card/card.xd.component.ts' },
  secondaryEntries: {},
  reExports: [],
  modules: new Map([['/ws/libraries/ui/src/card/card.xd.component.ts', 'card/card.xd.component']]),
  exports: {},
  declarations: new Map(),
  selectors: [],
  entrySideEffects: false
} as LibraryAnalysis;

describe('createExternalMatcher()', () => {
  it('leaves out the Xaendar packages, recording them, and the dependencies of the library, optional ones too, by name or by path', () => {
    const xaendarPackages = new Set<string>();
    const external = createExternalMatcher({ dependencies: { lit: '^3.0.0' }, peerDependencies: { '@acme/icons': '^1.0.0' }, optionalDependencies: { 'web-vitals': '^4.0.0' } }, xaendarPackages);

    expect(external('@xaendar/core')).toBe(true);
    expect(external('@xaendar/core/testing')).toBe(true);
    expect(external('@xaendar/directives')).toBe(true);
    expect(external('lit')).toBe(true);
    expect(external('lit/decorators.js')).toBe(true);
    expect(external('@acme/icons')).toBe(true);
    expect(external('web-vitals')).toBe(true);
    expect(external('lit-element')).toBe(false);
    expect(external('./card')).toBe(false);
    expect(xaendarPackages).toEqual(new Set(['@xaendar/core', '@xaendar/directives']));
    expect(createExternalMatcher({}, new Set())('lit')).toBe(false);
  });
});

describe('createLibraryBuildConfig()', () => {
  it('builds an ES module for each entry, without minifying the code nor writing the ids of the modules', () => {
    const babel = { name: 'babel' };
    const external = () => false;
    const moduleChecks = new Map();

    const config = createLibraryBuildConfig(LIBRARY, [babel], ANALYSIS, '/ws/dist/ui', external, false, moduleChecks);

    expect(config).toMatchObject({
      configFile: false,
      root: '/ws/libraries/ui',
      build: {
        outDir: '/ws/dist/ui',
        emptyOutDir: true,
        copyPublicDir: false,
        minify: false,
        cssMinify: true,
        cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
        target: 'esnext',
        ssr: false,
        lib: { entry: ANALYSIS.entries, formats: ['es'] },
        rolldownOptions: { external, output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[hash].js', comments: { jsdoc: false } }, experimental: { attachDebugInfo: 'none' } }
      }
    });
    expect(config.ssr).toBeUndefined();
    expect(config.plugins?.map(plugin => (plugin as Plugin).name)).toEqual(['babel', 'xaendar:source', 'xaendar', 'xaendar:library-side-effects', 'xaendar:library-stylesheets', 'xaendar:library-packages']);
    expect(xaendarPlugin).toHaveBeenCalledWith({ library: LIBRARY, moduleChecks });
  });

  it('builds the library for the server into the folder server, its dependencies inlined but the external ones', () => {
    const config = createLibraryBuildConfig(LIBRARY, undefined, ANALYSIS, '/ws/dist/ui', () => false, true);

    expect(config.build).toMatchObject({ outDir: '/ws/dist/ui/server', ssr: true });
    expect(config.ssr).toEqual({ noExternal: true });
    expect(config.plugins?.map(plugin => (plugin as Plugin).name)).toEqual(['xaendar:source', 'xaendar', 'xaendar:library-side-effects', 'xaendar:library-stylesheets']);
  });

  it('marks the modules declaring a component or a directive as having side effects', () => {
    const plugin = createLibraryBuildConfig(LIBRARY, [], ANALYSIS, '/ws/dist/ui', () => false, false).plugins!.at(-3) as Plugin;
    const transform = plugin.transform as (code: string, id: string) => unknown;

    expect(transform('code', '/ws/libraries/ui/src/card/card.xd.component.ts')).toEqual({ code: 'code', moduleSideEffects: true });
    expect(transform('code', '/ws/libraries/ui/src/format.ts')).toBeUndefined();
  });

  it.each(['/ws/libraries/ui/src/theme.css', '/ws/libraries/ui/src/card/card.module.css', '/ws/libraries/ui/src/theme.scss', '/ws/libraries/ui/src/theme.less'])('fails on the stylesheet %s a module imports, which no module of the package would load', id => {
    const plugin = createLibraryBuildConfig(LIBRARY, [], ANALYSIS, '/ws/dist/ui', () => false, false).plugins!.at(-2) as Plugin;
    const transform = plugin.transform as (code: string, id: string) => unknown;

    expect(() => transform('', id)).toThrow(new XaendarPluginError(`${id} is imported by a module of @acme/ui: its package would hold the stylesheet without any module loading it. A library shares its styles through the styleUrl of its components`));
  });

  it('builds a stylesheet imported with a query, a value of the module, and the stylesheets of the components', () => {
    const plugin = createLibraryBuildConfig(LIBRARY, [], ANALYSIS, '/ws/dist/ui', () => false, false).plugins!.at(-2) as Plugin;
    const transform = plugin.transform as (code: string, id: string) => unknown;

    expect(transform('', '/ws/libraries/ui/src/theme.css?inline')).toBeUndefined();
    expect(transform('', '/ws/libraries/ui/src/theme.css?url')).toBeUndefined();
    expect(transform('', '\0virtual:xaendar-style?path=/ws/libraries/ui/src/card/card.css&lang.js')).toBeUndefined();
    expect(transform('', '/ws/libraries/ui/src/card/card.xd.component.ts')).toBeUndefined();
  });
});
