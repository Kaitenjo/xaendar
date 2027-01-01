import { beforeEach, describe, expect, it, vi } from 'vitest';

const REGISTRY = vi.hoisted(() => ({ isEmpty: false, key: 'ext' }));

vi.mock('@xaendar/compiler', () => ({
  loadCompilerExtensions: vi.fn(async () => ({ registry: REGISTRY }))
}));

vi.mock('vite', () => ({
  build: vi.fn()
}));

vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
  realpathSync: { native: vi.fn() }
}));

vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  readFile: vi.fn(),
  writeFile: vi.fn()
}));

vi.mock('@xaendar/language-core', () => ({
  disposeLanguageService: vi.fn()
}));

vi.mock('../../registry/metadata-registry/metadata-registry', () => ({
  clearMetadataRegistry: vi.fn()
}));

vi.mock('../library-analysis/library-analysis.utils', () => ({
  analyzeLibrary: vi.fn(),
  createLibraryProgram: vi.fn()
}));

vi.mock('../library-build-config/library-build-config.utils', () => ({
  createExternalMatcher: vi.fn(),
  createLibraryBuildConfig: vi.fn((_library, _plugins, _analysis, _outDir, _external, server: boolean) => ({ server }))
}));

vi.mock('../library-custom-elements/library-custom-elements.utils', () => ({
  CUSTOM_ELEMENTS_MANIFEST: 'custom-elements.json',
  createCustomElementsManifest: vi.fn()
}));

vi.mock('../library-wrappers/library-wrappers.utils', () => ({
  addWrappersToPackageJson: vi.fn(),
  collectElementWrappers: vi.fn(),
  writeLibraryWrappers: vi.fn()
}));

vi.mock('../library-declarations/library-declarations.utils', () => ({
  checkLibraryDeclarations: vi.fn(),
  emitLibraryDeclarations: vi.fn()
}));

vi.mock('../library-element-types/library-element-types.utils', () => ({
  collectLibraryElements: vi.fn(),
  hasLibraryComponents: vi.fn(),
  writeElementsModule: vi.fn(),
  writeLibraryElementTypes: vi.fn()
}));

vi.mock('../library-form-fields/library-form-fields.utils', () => ({
  collectFormFields: vi.fn(() => new Map([['ui-field', { attributes: ['name'], members: [] }]])),
  collectInputTypes: vi.fn(() => ({ booleans: new Set(), nulls: new Set(['ui-field.value']) }))
}));

vi.mock('../library-package/library-package.utils', () => ({
  createLibraryManifest: vi.fn(() => ({ schemaVersion: 1 })),
  createLibraryPackageJson: vi.fn(() => ({ name: '@acme/ui' })),
  findUndeclaredTypePackages: vi.fn(() => [])
}));

vi.mock('../library-ranges/library-ranges.utils', () => ({
  resolveWorkspaceRanges: vi.fn(() => [])
}));

vi.mock('../library-texts/library-texts.utils', () => ({
  copyLibraryTexts: vi.fn()
}));

vi.mock('../library-tokens/library-tokens.utils', () => ({
  LIBRARY_TOKENS: 'tokens.css',
  addTokensToElements: vi.fn(),
  addTokensToPackageJson: vi.fn(),
  readLibraryTokens: vi.fn()
}));

import { type LibraryManifest, loadCompilerExtensions } from '@xaendar/compiler';
import { disposeLanguageService } from '@xaendar/language-core';
import { existsSync, realpathSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { build, type Rolldown } from 'vite';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import { getClientModuleFiles, registerClientModules } from '../../registry/client-module-registry/client-module-registry';
import { clearMetadataRegistry } from '../../registry/metadata-registry/metadata-registry';
import { resolvePosixPath } from '../../utils/path/path.utils';
import { analyzeLibrary, createLibraryProgram } from '../library-analysis/library-analysis.utils';
import { createExternalMatcher, createLibraryBuildConfig } from '../library-build-config/library-build-config.utils';
import { createCustomElementsManifest } from '../library-custom-elements/library-custom-elements.utils';
import { checkLibraryDeclarations, emitLibraryDeclarations } from '../library-declarations/library-declarations.utils';
import { collectLibraryElements, hasLibraryComponents, writeElementsModule, writeLibraryElementTypes } from '../library-element-types/library-element-types.utils';
import { collectFormFields, collectInputTypes } from '../library-form-fields/library-form-fields.utils';
import { createLibraryManifest, createLibraryPackageJson, findUndeclaredTypePackages } from '../library-package/library-package.utils';
import { resolveWorkspaceRanges } from '../library-ranges/library-ranges.utils';
import { copyLibraryTexts } from '../library-texts/library-texts.utils';
import { addTokensToElements, addTokensToPackageJson, readLibraryTokens } from '../library-tokens/library-tokens.utils';
import { addWrappersToPackageJson, collectElementWrappers, writeLibraryWrappers } from '../library-wrappers/library-wrappers.utils';
import { buildLibrary } from './build-library';

/**
 * The folder the build runs in, with its drive on Windows, which `resolve()` takes from it.
 */
const WORKSPACE = resolvePosixPath('/ws');

/**
 * The folder of the library, resolved.
 */
const ROOT = resolvePosixPath('/ws/libraries/ui');

/**
 * The folder of its build, resolved.
 */
const OUT_DIR = resolvePosixPath('/ws/dist/ui');

/**
 * What the build reads of its sources.
 */
const ANALYSIS = { base: `${ROOT}/src` };

/**
 * The program of the library.
 */
const PROGRAM = { program: true };

/**
 * The failure of the read of a missing file or folder.
 */
const MISSING = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });

/**
 * The matcher of the imports left to the application.
 */
const EXTERNAL = () => false;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readdir).mockRejectedValue(MISSING);
  vi.spyOn(process, 'cwd').mockReturnValue(WORKSPACE);
  vi.mocked(readFile).mockResolvedValue('{ "name": "@acme/ui", "version": "1.4.0" }');
  vi.mocked(createLibraryProgram).mockReturnValue(PROGRAM as never);
  vi.mocked(analyzeLibrary).mockResolvedValue(ANALYSIS as never);
  vi.mocked(createExternalMatcher).mockReturnValue(EXTERNAL);
  vi.mocked(existsSync).mockReturnValue(false);
});

describe('buildLibrary()', () => {
  it('builds the library for the browser, emits its declarations, then writes its manifest, its package.json and its texts', async () => {
    const plugins = [{ name: 'babel' }];

    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', plugins, xaendarVersion: '1.2.0' });

    const library = { name: '@acme/ui', root: ROOT, entry: `${ROOT}/src/public-api.ts`, ssr: false, customElements: [] };
    expect(readFile).toHaveBeenCalledWith(`${ROOT}/package.json`, 'utf-8');
    expect(createLibraryProgram).toHaveBeenCalledWith(library, OUT_DIR);
    expect(analyzeLibrary).toHaveBeenCalledWith(library, PROGRAM);
    expect(createLibraryManifest).toHaveBeenCalledWith({ name: '@acme/ui', version: '1.4.0' }, ANALYSIS, PROGRAM, library, '1.2.0', REGISTRY);
    expect(loadCompilerExtensions).toHaveBeenCalledExactlyOnceWith(ROOT, { compilerExtensions: undefined, configDir: WORKSPACE });
    expect(createLibraryBuildConfig).toHaveBeenCalledExactlyOnceWith(library, plugins, ANALYSIS, OUT_DIR, EXTERNAL, false, new Map());
    expect(build).toHaveBeenCalledExactlyOnceWith({ server: false });
    const xaendarPackages = vi.mocked(createExternalMatcher).mock.calls[0][1];
    expect(createExternalMatcher).toHaveBeenCalledWith({ name: '@acme/ui', version: '1.4.0' }, new Set());
    expect(emitLibraryDeclarations).toHaveBeenCalledWith(PROGRAM, ANALYSIS, xaendarPackages);
    expect(vi.mocked(emitLibraryDeclarations).mock.calls[0][2]).toBe(xaendarPackages);
    expect(createLibraryPackageJson).toHaveBeenCalledWith({ name: '@acme/ui', version: '1.4.0' }, ANALYSIS, false, '1.2.0', xaendarPackages);
    expect(vi.mocked(createLibraryPackageJson).mock.calls[0][4]).toBe(xaendarPackages);
    expect(writeFile).toHaveBeenCalledWith(`${OUT_DIR}/xaendar-manifest.json`, '{\n  "schemaVersion": 1\n}\n', 'utf-8');
    expect(writeFile).toHaveBeenCalledWith(`${OUT_DIR}/package.json`, '{\n  "name": "@acme/ui"\n}\n', 'utf-8');
    expect(copyLibraryTexts).toHaveBeenCalledExactlyOnceWith(ROOT, WORKSPACE, OUT_DIR);
  });

  it('refuses a folder of the package the build would empty holding the library or the workspace, or outside the workspace', async () => {
    for (const outDir of ['/ws/libraries/ui', '/ws/libraries', '.', '/', '/elsewhere/ui', '/ws-other']) {
      await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir, xaendarVersion: '1.2.0' }), outDir).rejects.toThrow('the build empties it first');
    }

    await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '.', xaendarVersion: '1.2.0' })).rejects.toThrow(`The outDir ${WORKSPACE} of the library ${ROOT} holds its sources or the workspace`);
    await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/elsewhere', xaendarVersion: '1.2.0' })).rejects.toThrow('is outside the workspace');
    expect(build).not.toHaveBeenCalled();
    expect(readFile).not.toHaveBeenCalled();
  });

  it.each([
    ['names another package', '{ "name": "@acme/components", "version": "1.4.0" }', 'its package.json names the package @acme/components'],
    ['names no package', '{ "version": "1.4.0" }', 'its package.json names no package']
  ])('refuses a library whose package.json %s, before writing anything', async (_, packageJson, message) => {
    vi.mocked(readFile).mockResolvedValueOnce(packageJson);

    await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' })).rejects.toThrow(`The library ${ROOT} is named @acme/ui, but ${message}: the applications install it by the name of its package.json, which its manifest records. Give the library in libs of xaendar.json and its package.json the same name`);
    expect(createLibraryProgram).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('refuses a folder of the package written through a link to the library, comparing real paths', async () => {
    const links: Record<string, string> = { [WORKSPACE]: WORKSPACE, [ROOT]: `${WORKSPACE}/libraries/real-ui`, [`${WORKSPACE}/libraries/real-ui`]: `${WORKSPACE}/libraries/real-ui` };
    vi.mocked(existsSync).mockImplementation(path => Object.hasOwn(links, path as string));
    vi.mocked(realpathSync.native).mockImplementation((path => links[path as string]) as typeof realpathSync.native);

    await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/real-ui', outDir: '/ws/libraries/ui', xaendarVersion: '1.2.0' })).rejects.toThrow(`The outDir ${WORKSPACE}/libraries/real-ui of the library ${WORKSPACE}/libraries/real-ui holds its sources or the workspace`);
    expect(readFile).not.toHaveBeenCalled();
  });

  it.each([
    ['sources', ['public-api.ts', 'card'], MISSING, 'files no build of the library wrote'],
    ['a package without a name', ['package.json'], '{}', 'files no build of the library wrote'],
    ['the package of another library', ['package.json', 'xaendar-manifest.json'], '{ "name": "@acme/forms" }', 'the package @acme/forms']
  ])('refuses a folder of the package holding %s, before writing anything', async (_, files, packageJson, held) => {
    vi.mocked(readdir).mockResolvedValue(files as never);
    vi.mocked(readFile).mockImplementation(async path => {
      if (path === `${ROOT}/package.json`) {
        return '{ "name": "@acme/ui" }';
      }

      if (packageJson instanceof Error) {
        throw packageJson;
      }

      return packageJson;
    });

    await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' })).rejects.toThrow(`The outDir ${OUT_DIR} of the library ${ROOT} holds ${held}: the build empties it first. Choose a folder of its own, such as dist/<library>, or delete this one if nothing in it is needed`);

    expect(readFile).toHaveBeenCalledWith(`${OUT_DIR}/package.json`, 'utf-8');
    expect(build).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it.each([
    ['an earlier build of the library', ['package.json', 'chunks'], '{ "name": "@acme/ui" }'],
    ['nothing', [], MISSING],
    ['a repository alone, which Vite keeps', ['.git'], MISSING]
  ])('builds into a folder holding %s', async (_, files, packageJson) => {
    vi.mocked(readdir).mockResolvedValue(files as never);
    vi.mocked(readFile).mockImplementation(async path => {
      if (path === `${OUT_DIR}/package.json` && packageJson instanceof Error) {
        throw packageJson;
      }

      return '{ "name": "@acme/ui" }';
    });

    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });

    expect(build).toHaveBeenCalledOnce();
  });

  it('throws any other failure reading the folder of the package', async () => {
    vi.mocked(readdir).mockRejectedValue(Object.assign(new Error('ENOTDIR'), { code: 'ENOTDIR' }));

    await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' })).rejects.toThrow('ENOTDIR');
    expect(build).not.toHaveBeenCalled();
  });

  it('names the library in the folder of the package right after the build of the browser, so that the next build may empty it when this one stops halfway', async () => {
    vi.mocked(build).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('server'));

    await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', ssr: true, xaendarVersion: '1.2.0' })).rejects.toThrow('server');

    expect(writeFile).toHaveBeenCalledExactlyOnceWith(`${OUT_DIR}/package.json`, '{"name":"@acme/ui"}\n', 'utf-8');
  });

  it('fails with the error of the author of the library alone, whether a check or a plugin of the build finds it', async () => {
    const options = { name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' };
    const imported = new XaendarPluginError('theme.css is imported by a module of @acme/ui');
    vi.mocked(build).mockRejectedValueOnce(Object.assign(new Error('Build failed with 2 errors'), { errors: [new Error('other'), imported] }));

    await expect(buildLibrary(options)).rejects.toBe(imported);
    await expect(buildLibrary({ ...options, outDir: '.' })).rejects.toBeInstanceOf(XaendarPluginError);
    await expect(buildLibrary({ ...options, name: '@acme/components' })).rejects.toBeInstanceOf(XaendarPluginError);

    const failure = Object.assign(new Error('Build failed with 1 error'), { errors: [new Error('Unexpected token')] });
    vi.mocked(build).mockRejectedValueOnce(failure);
    await expect(buildLibrary(options)).rejects.toBe(failure);
  });

  it('checks its declarations before the builds empty the folder of the package, which a failure leaves as it is', async () => {
    vi.mocked(checkLibraryDeclarations).mockImplementationOnce(() => {
      throw new Error('TS5051');
    });

    await expect(buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' })).rejects.toThrow('TS5051');

    expect(checkLibraryDeclarations).toHaveBeenCalledWith(PROGRAM);
    expect(build).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('builds the library for the server too when it renders there', async () => {
    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', ssr: true, xaendarVersion: '1.2.0' });

    expect(build).toHaveBeenNthCalledWith(1, { server: false });
    expect(build).toHaveBeenNthCalledWith(2, { server: true });
    // The same checks of the modules, whose warnings are printed once
    const [browser, server] = vi.mocked(createLibraryBuildConfig).mock.calls.map(args => args[6]);
    expect(browser).toBeInstanceOf(Map);
    expect(server).toBe(browser);
    expect(createLibraryPackageJson).toHaveBeenCalledWith(expect.anything(), ANALYSIS, true, '1.2.0', new Set());
  });

  it('forgets what an earlier build registered, and reads the libraries of the workspace it depends on from their builds', async () => {
    vi.mocked(readFile).mockResolvedValueOnce('{ "name": "charts", "version": "1.0.0" }');
    // The application of the workspace, built first in the same process
    registerClientModules({ 'charts.js': { type: 'chunk', fileName: 'charts.js', imports: [], dynamicImports: [], modules: { '/ws/libraries/charts/src/pie.ts': { code: 'pie' } } } } as unknown as Rolldown.OutputBundle, '/');
    expect(getClientModuleFiles('/ws/libraries/charts/src/pie.ts')).toEqual(['/charts.js']);
    await buildLibrary({ name: 'charts', root: '/ws/libraries/charts', outDir: '/ws/dist/charts', dependencies: { '@acme/ui': '/ws/dist/ui' }, xaendarVersion: '1.2.0' });

    expect(clearMetadataRegistry).toHaveBeenCalledOnce();
    expect(getClientModuleFiles('/ws/libraries/charts/src/pie.ts')).toBeUndefined();
    expect(disposeLanguageService).toHaveBeenCalledOnce();
    expect(createLibraryProgram).toHaveBeenCalledWith(expect.objectContaining({ name: 'charts', dependencies: { '@acme/ui': '/ws/dist/ui' } }), resolvePosixPath('/ws/dist/charts'));
    expect(createLibraryBuildConfig).toHaveBeenCalledWith(expect.objectContaining({ dependencies: { '@acme/ui': '/ws/dist/ui' } }), undefined, ANALYSIS, resolvePosixPath('/ws/dist/charts'), EXTERNAL, false, new Map());
  });

  it('writes the Custom Elements Manifest of its elements when the library defines some, described before the builds', async () => {
    vi.mocked(createCustomElementsManifest).mockReturnValueOnce({ schemaVersion: '2.1.0', modules: [] });

    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });
    expect(createCustomElementsManifest).toHaveBeenCalledExactlyOnceWith(ANALYSIS, PROGRAM, REGISTRY);
    expect(vi.mocked(createCustomElementsManifest).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(build).mock.invocationCallOrder[0]);
    expect(writeFile).toHaveBeenCalledWith(`${OUT_DIR}/custom-elements.json`, '{\n  "schemaVersion": "2.1.0",\n  "modules": []\n}\n', 'utf-8');

    vi.mocked(writeFile).mockClear();
    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });
    expect(vi.mocked(writeFile).mock.calls.map(([path]) => path)).not.toContain(`${OUT_DIR}/custom-elements.json`);
  });

  it('writes the design tokens of the library, listed in its manifests, read before the builds', async () => {
    const options = { name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' };
    const tokens = [{ name: '--ui-accent', value: 'red' }];
    const manifest = { schemaVersion: '2.1.0' as const, modules: [] };
    vi.mocked(readLibraryTokens).mockResolvedValueOnce({ css: ':root { --ui-accent: red }\n', tokens }).mockResolvedValueOnce({ css: '', tokens });
    vi.mocked(createCustomElementsManifest).mockReturnValueOnce(manifest);
    await buildLibrary(options);

    expect(vi.mocked(readLibraryTokens).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(build).mock.invocationCallOrder[0]);
    expect(addTokensToElements).toHaveBeenCalledExactlyOnceWith(manifest, ANALYSIS, tokens);
    expect(addTokensToPackageJson).toHaveBeenCalledOnce();
    expect(writeFile).toHaveBeenCalledWith(`${OUT_DIR}/tokens.css`, ':root { --ui-accent: red }\n', 'utf-8');
    expect(writeFile).toHaveBeenCalledWith(`${OUT_DIR}/xaendar-manifest.json`, `${JSON.stringify({ schemaVersion: 1, tokens }, null, 2)}\n`, 'utf-8');

    // A library of directives defines no element
    await buildLibrary(options);
    expect(addTokensToElements).toHaveBeenCalledOnce();
  });

  it('writes the ranges only the workspace reads as the ones the applications install, warning of the ones left', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(resolveWorkspaceRanges).mockImplementationOnce(packageJson => {
      packageJson.dependencies = { '@acme/kit': '^1.0.0', tslib: 'catalog:' };
      return ['tslib@catalog:'];
    });

    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });

    expect(resolveWorkspaceRanges).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: '@acme/ui' }), expect.objectContaining({ root: ROOT }));
    expect(JSON.parse(vi.mocked(writeFile).mock.lastCall![1] as string)).toEqual({ name: '@acme/ui', dependencies: { '@acme/kit': '^1.0.0', tslib: 'catalog:' } });
    expect(warn).toHaveBeenCalledExactlyOnceWith('⚠  The package of @acme/ui depends on tslib@catalog:, which npm publish leaves as written: nobody could install the package. Write a version in the package.json of the library, or publish a catalog: one with pnpm from the root of the workspace');

    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });

    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('warns of the packages its types import and its package.json does not declare', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const imported = new Set(['clsx', '@types/node']);
    vi.mocked(emitLibraryDeclarations).mockReturnValueOnce(imported);
    vi.mocked(findUndeclaredTypePackages).mockReturnValueOnce(['@types/node', 'clsx']);

    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });

    expect(findUndeclaredTypePackages).toHaveBeenCalledExactlyOnceWith(imported, { name: '@acme/ui', version: '1.4.0' });
    expect(warn).toHaveBeenCalledExactlyOnceWith('⚠  The types of @acme/ui import @types/node, clsx, which its package.json does not declare: TypeScript may not find it in an application installing the library. Add it to the dependencies or to the peerDependencies of @acme/ui');
    warn.mockRestore();
  });

  it('writes the wrappers of its elements for the frameworks the library lists', async () => {
    const elements = [{ selector: 'ui-card', local: 'Card', className: 'Card', exportName: 'Card', module: 'card/card', type: 'Card' }];
    const manifest = { schemaVersion: '2.1.0' as const, modules: [] };
    const options = { name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' };
    vi.mocked(collectLibraryElements).mockReturnValueOnce(elements).mockReturnValueOnce(undefined).mockReturnValueOnce(elements);
    vi.mocked(createCustomElementsManifest).mockReturnValueOnce(manifest).mockReturnValueOnce(undefined).mockReturnValueOnce(manifest);
    vi.mocked(collectElementWrappers).mockReturnValueOnce([]);

    await buildLibrary({ ...options, wrappers: ['vue'] });
    expect(collectElementWrappers).toHaveBeenCalledExactlyOnceWith(ANALYSIS, elements, manifest, new Map([['ui-field', { attributes: ['name'], members: [] }]]), { booleans: new Set(), nulls: new Set(['ui-field.value']) });
    expect(collectFormFields).toHaveBeenCalledExactlyOnceWith(ANALYSIS, elements, PROGRAM);
    expect(collectInputTypes).toHaveBeenCalledExactlyOnceWith(ANALYSIS, elements, PROGRAM);
    expect(writeLibraryWrappers).toHaveBeenCalledExactlyOnceWith(OUT_DIR, [], ['vue']);
    expect(addWrappersToPackageJson).toHaveBeenCalledExactlyOnceWith(vi.mocked(createLibraryPackageJson).mock.results.at(-1)!.value, [], ['vue']);
    // They load the signals
    expect(vi.mocked(createLibraryPackageJson).mock.lastCall![4]).toContain('@xaendar/signals');

    // No element to wrap, no framework
    await buildLibrary({ ...options, wrappers: ['vue'] });
    await buildLibrary({ ...options, wrappers: [] });
    expect(writeLibraryWrappers).toHaveBeenCalledOnce();
  });

  it('writes the module defining its elements and the declarations typing them when the library defines some', async () => {
    const elements = [{ selector: 'ui-card', local: 'Card', className: 'Card', exportName: 'Card', module: 'card/card', type: 'Card' }];
    vi.mocked(collectLibraryElements).mockReturnValueOnce(undefined).mockReturnValueOnce(elements).mockReturnValueOnce(undefined);
    vi.mocked(hasLibraryComponents).mockReturnValueOnce(false).mockReturnValueOnce(true).mockReturnValueOnce(true);

    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });
    expect(writeLibraryElementTypes).not.toHaveBeenCalled();
    expect(writeElementsModule).not.toHaveBeenCalled();

    const declarations = {};
    vi.mocked(createLibraryManifest).mockReturnValueOnce({ declarations } as LibraryManifest);
    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });
    expect(collectLibraryElements).toHaveBeenCalledWith(ANALYSIS);
    expect(writeLibraryElementTypes).toHaveBeenCalledExactlyOnceWith(OUT_DIR, ANALYSIS, elements, new Map([['ui-field', { attributes: ['name'], members: [] }]]), declarations);
    expect(collectFormFields).toHaveBeenLastCalledWith(ANALYSIS, elements, PROGRAM);
    expect(writeElementsModule).toHaveBeenCalledExactlyOnceWith(OUT_DIR, ANALYSIS, false);
    expect(hasLibraryComponents).toHaveBeenCalledWith(ANALYSIS);

    // Customized built-in elements only: defined, their tags typed by the DOM already
    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });
    expect(writeLibraryElementTypes).toHaveBeenCalledOnce();
    expect(writeElementsModule).toHaveBeenCalledTimes(2);
  });

  it('tells in the manifest the elements the browser takes for fields of a form', async () => {
    const [field, card] = ['Field', 'Card'].map(name => ({ selector: `ui-${name.toLowerCase()}`, local: name, className: name, exportName: name, module: 'ui', type: name }));
    vi.mocked(collectLibraryElements).mockReturnValueOnce([field, card]);
    vi.mocked(createLibraryManifest).mockReturnValueOnce({ declarations: { 'ui#Field': {}, 'ui#Card': {} } } as unknown as LibraryManifest);

    await buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });
    const [, text] = vi.mocked(writeFile).mock.calls.find(([path]) => path === `${OUT_DIR}/xaendar-manifest.json`)!;
    expect(JSON.parse(text as string)).toEqual({ declarations: { 'ui#Field': { formAssociated: true }, 'ui#Card': {} } });
  });

  it('runs builds started together one after the other, in the order of the calls, the compiler keeping its registries for the process', async () => {
    let finish!: () => void;
    vi.mocked(build).mockReturnValueOnce(new Promise(resolve => finish = () => resolve(undefined as never)));
    vi.mocked(readFile).mockResolvedValueOnce('{ "name": "@acme/ui", "version": "1.4.0" }').mockResolvedValueOnce('{ "name": "charts", "version": "1.0.0" }');

    const first = buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });
    const second = buildLibrary({ name: 'charts', root: '/ws/libraries/charts', outDir: '/ws/dist/charts', xaendarVersion: '1.2.0' });
    await vi.waitFor(() => expect(build).toHaveBeenCalledOnce());
    expect(clearMetadataRegistry).toHaveBeenCalledOnce();
    expect(createLibraryProgram).toHaveBeenCalledOnce();

    finish();
    await first;
    await second;
    expect(clearMetadataRegistry).toHaveBeenCalledTimes(2);
    expect(vi.mocked(createLibraryProgram).mock.calls.map(([library]) => library.name)).toEqual(['@acme/ui', 'charts']);
  });

  it('runs a build once the one before failed', async () => {
    const failed = buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/elsewhere', xaendarVersion: '1.2.0' });
    const built = buildLibrary({ name: '@acme/ui', root: '/ws/libraries/ui', outDir: '/ws/dist/ui', xaendarVersion: '1.2.0' });

    await expect(failed).rejects.toThrow('is outside the workspace');
    await expect(built).resolves.toBeUndefined();
    expect(build).toHaveBeenCalledOnce();
  });
});
