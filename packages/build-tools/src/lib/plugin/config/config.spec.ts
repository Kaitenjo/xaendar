import { findPackageLibraries, loadCompilerExtensions, type LoadedCompilerExtensions, type PackageLibrary } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { UserConfig } from 'vite';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@xaendar/compiler', async (importOriginal) => ({
  ...await importOriginal<typeof import('@xaendar/compiler')>(),
  findPackageLibraries: vi.fn(),
  loadCompilerExtensions: vi.fn(async () => ({ extensions: [], registry: { isEmpty: true }, fingerprint: '', sources: [] }))
}));

vi.mock('../../utils/i18n-runtime/i18n-runtime.utils', () => ({ startI18nRuntime: vi.fn() }));

import { RUNTIME_PACKAGES } from '../../costants/runtime-packages';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import { startI18nRuntime } from '../../utils/i18n-runtime/i18n-runtime.utils';
import { createConfigHook } from './config';

/**
 * The state the hook reads, without the options of TypeScript, which it only hands to the search for the packages to optimize.
 */
type ConfigState = Omit<Parameters<typeof createConfigHook>[0], 'host' | 'compilerOptions'>;

/**
 * Creates the hook for a state, which it writes to.
 */
const createHook = (state: ConfigState, i18n?: Parameters<typeof createConfigHook>[1]) => createConfigHook(Object.assign(state, { host: {} as Parameters<typeof createConfigHook>[0]['host'], compilerOptions: {} }), i18n);

/**
 * Runs the hook as Vite does, without the parameters it does not read, nor the command when it is no build.
 */
const run = (hook: ReturnType<typeof createConfigHook>, mode = 'development', command?: 'build') => (hook as unknown as (config: object, env: { mode: string, command?: string | undefined }) => Promise<unknown>)({}, { mode, command });

/**
 * The security the runtime applies with the defaults of xaendar.json.
 */
const DEFAULT_SECURITY = '{"urls":"remove","resourceUrls":"remove","trustedOrigins":[],"rejectUnsafeBindings":true}';

/**
 * What the dev server searches the packages to optimize with (see `createDependencyScanPlugin`).
 */
const SCAN = { plugins: [expect.objectContaining({ name: 'xaendar:dependency-scan' })] };

/**
 * A library of the workspace, resolved.
 */
const LIBRARY = { name: '@acme/ui', root: '/ws/libraries/ui', entry: '/ws/libraries/ui/src/public-api.ts', ssr: false, customElements: [] };

describe('createConfigHook()', () => {
  it('sets the application type to custom when the plugin renders on the server', async () => {
    expect(await run(createHook({ security: {}, ssr: { entry: 'entry-server.ts' } }))).toEqual({ appType: 'custom', resolve: { dedupe: RUNTIME_PACKAGES }, ssr: { noExternal: [/^@xaendar\//] }, define: { __XAENDAR_DEV__: 'true', __XAENDAR_HYDRATION__: 'true', __XAENDAR_SECURITY__: DEFAULT_SECURITY } });
  });

  it('turns the hydration of core off when the plugin does not render on the server', async () => {
    expect(await run(createHook({ security: {} }))).toEqual({ resolve: { dedupe: RUNTIME_PACKAGES }, define: { __XAENDAR_DEV__: 'true', __XAENDAR_HYDRATION__: 'false', __XAENDAR_SECURITY__: DEFAULT_SECURITY } });
    // the public origin of the site, when the project declares one
    expect(((await run(createHook({ security: {}, ssr: { entry: 'entry-server.ts', origin: 'https://example.com' } }))) as { define: Record<string, string> }).define['__XAENDAR_ORIGIN__']).toBe('"https://example.com"');
  });

  it('fails for a package of Xaendar of another version than the compiler, before anything else reads the packages', async () => {
    const root = mkdtempSync(join(tmpdir(), 'xaendar-config-'));
    mkdirSync(join(root, 'node_modules/@xaendar/core'), { recursive: true });
    writeFileSync(join(root, 'package.json'), '{ "dependencies": { "@xaendar/core": "*" } }');
    writeFileSync(join(root, 'node_modules/@xaendar/core/package.json'), '{ "version": "0.9.0" }');
    vi.mocked(findPackageLibraries).mockClear();
    try {
      await expect(run(createHook({ security: {}, library: { ...LIBRARY, root } }))).rejects.toThrow('the project has @xaendar/core 0.9.0');
      expect(findPackageLibraries).not.toHaveBeenCalled();
    } finally {
      rmSync(root, { recursive: true });
    }
  });

  it('turns the checks of development of core off in the mode production', async () => {
    expect(await run(createHook({ security: {} }), 'production')).toEqual({ resolve: { dedupe: RUNTIME_PACKAGES }, define: { __XAENDAR_DEV__: 'false', __XAENDAR_HYDRATION__: 'false', __XAENDAR_SECURITY__: DEFAULT_SECURITY } });
  });

  it('turns them off in a build whatever its mode', async () => {
    expect(await run(createHook({ security: {} }), 'staging', 'build')).toMatchObject({ define: { __XAENDAR_DEV__: 'false' } });
    expect(await run(createHook({ security: {} }), 'staging')).toMatchObject({ define: { __XAENDAR_DEV__: 'true' } });
  });

  it('adds the devtools to a dev server alone, optimizing the entries of the runtime with the application', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'xaendar-config-'));
    vi.spyOn(process, 'cwd').mockReturnValue(cwd);
    mkdirSync(join(cwd, 'node_modules/@xaendar/core'), { recursive: true });
    mkdirSync(join(cwd, 'node_modules/@xaendar/di'), { recursive: true });
    const start = async (mode: string, command: string): Promise<[boolean | undefined, object | undefined]> => {
      const state = { security: {}, devtools: true };
      const config = await (createHook(state) as unknown as (config: object, env: object) => Promise<UserConfig>)({}, { mode, command });
      return [state.devtools, config.optimizeDeps];
    };
    try {
      expect(await start('development', 'serve')).toEqual([true, { include: ['@xaendar/core/devtools', '@xaendar/di/devtools'], exclude: ['@xaendar/devtools'], rolldownOptions: SCAN }]);
      expect(await start('development', 'build')).toEqual([false, undefined]);
      expect(await start('production', 'serve')).toEqual([false, { rolldownOptions: SCAN }]);

      // The packages of a project with libraries are not optimized
      vi.mocked(findPackageLibraries).mockReturnValueOnce([{ root: '/lib', manifest: { name: '@acme/ui', exports: { '.': {} } } } as unknown as PackageLibrary]);
      const [, optimizeDeps] = await start('development', 'serve');
      expect(optimizeDeps).toEqual({ include: ['@acme/ui', '@xaendar/di/devtools'], exclude: expect.arrayContaining(['@xaendar/core', '@xaendar/devtools']), rolldownOptions: SCAN });
    } finally {
      vi.mocked(process.cwd).mockRestore();
      rmSync(cwd, { recursive: true });
    }
  });

  it('leads the names of the libraries of the workspace to their sources', async () => {
    const config = await run(createHook({ security: {}, libraries: [LIBRARY] })) as { resolve: { alias: Array<{ find: RegExp, replacement: string }> } };

    expect(config.resolve.alias.map(({ find, replacement }) => [find.source, replacement])).toEqual([
      ['^@acme\\/ui$', '/ws/libraries/ui/src/public-api.ts'],
      ['^@acme\\/ui\\/(.*)$', '/ws/libraries/ui/src/$1']
    ]);
    expect(await run(createHook({ security: {}, ssr: { entry: 'entry-server.ts' }, libraries: [LIBRARY] }))).toMatchObject({ appType: 'custom', resolve: { alias: expect.any(Array) } });
  });

  it('defines the locale, the direction and the base of a build in a locale, and describes its page', async () => {
    const state = { security: {}, i18n: { locale: 'ar' } } as ConfigState;
    const hook = createHook(state) as unknown as (config: object, env: { mode: string }) => Promise<{ define: Record<string, string> }>;

    expect((await hook({ base: '/app/ar/' }, { mode: 'production' })).define['__XAENDAR_I18N__']).toBe('{"locale":"ar","dir":"rtl","base":"/app/ar/"}');
    expect(state.localeHtml).toEqual({ lang: 'ar', dir: 'rtl', base: '/app/ar/' });
    expect((await hook({}, { mode: 'development' })).define['__XAENDAR_I18N__']).toBe('{"locale":"ar","dir":"rtl","base":"/"}');
    expect(state.localeHtml).toEqual({ lang: 'ar', dir: 'rtl', base: undefined });
  });

  it('defines no locale without the i18n option', async () => {
    const state = { security: {} } as ConfigState;

    expect(((await run(createHook(state))) as { define: Record<string, string> }).define['__XAENDAR_I18N__']).toBeUndefined();
    expect(state.localeHtml).toBeUndefined();
  });

  it('fails for a locale that is no language tag', async () => {
    await expect(run(createHook({ security: {}, i18n: { locale: 'not_a_tag' } }))).rejects.toThrow('The i18n option of the plugin has the locale "not_a_tag"');
  });

  it('keeps one copy of the packages holding state, for a library linked from its own folder too', async () => {
    expect(((await run(createHook({ security: {} }))) as UserConfig).resolve?.dedupe).toEqual(expect.arrayContaining(['@xaendar/core', '@xaendar/reactivity', '@xaendar/di', '@xaendar/http', '@xaendar/i18n', '@xaendar/router']));
  });

  it('sets nothing else otherwise', async () => {
    expect(await run(createHook({ security: {}, libraries: [] }))).toEqual({ resolve: { dedupe: RUNTIME_PACKAGES }, define: { __XAENDAR_DEV__: 'true', __XAENDAR_HYDRATION__: 'false', __XAENDAR_SECURITY__: DEFAULT_SECURITY } });
  });
});

describe('createConfigHook() with compiled libraries', () => {
  const library = { manifest: { name: '@acme/ui', selectors: [], exports: { '.': {} } } } as unknown as PackageLibrary;

  it('optimizes the modules of the compiled libraries the project depends on', async () => {
    vi.mocked(findPackageLibraries).mockReturnValue([library]);
    const state: ConfigState = { security: {} };
    const config = await run(createHook(state)) as UserConfig;

    expect(findPackageLibraries).toHaveBeenCalledWith(process.cwd());
    expect(state.packageLibraries).toEqual([library]);
    expect(config.optimizeDeps).toEqual({ include: ['@acme/ui'], exclude: expect.arrayContaining(['@xaendar/core']) });
  });

  it('reads the compiled libraries of a library built from its own package.json, not from the folder Vite is launched from', async () => {
    vi.mocked(findPackageLibraries).mockClear().mockReturnValue([library]);
    const state: ConfigState = { security: {}, libraries: [LIBRARY], library: LIBRARY };
    await run(createHook(state));

    expect(findPackageLibraries).toHaveBeenCalledExactlyOnceWith(LIBRARY.root);
    expect(state.packageLibraries).toEqual([library]);
  });

  it('fails with the message alone for a library it cannot use, as one built by an earlier version', async () => {
    vi.mocked(findPackageLibraries).mockImplementationOnce(() => { throw new Error('@acme/ui 1.0.0 was compiled by Xaendar 1.5.2'); });

    await expect(run(createHook({ security: {} }))).rejects.toThrow(new XaendarPluginError('@acme/ui 1.0.0 was compiled by Xaendar 1.5.2'));
  });

  it('keeps the aliases of the libraries of the workspace beside them', async () => {
    vi.mocked(findPackageLibraries).mockReturnValue([library]);
    const config = await run(createHook({ security: {}, ssr: { entry: 'entry-server.ts' }, libraries: [LIBRARY] })) as UserConfig;

    expect(config).toMatchObject({ appType: 'custom', resolve: { alias: expect.any(Array), dedupe: expect.any(Array) } });
  });

  it('bundles the compiled libraries with the packages of Xaendar into the code of the server, which would import a second copy of core', async () => {
    vi.mocked(findPackageLibraries).mockReturnValue([library]);

    expect(((await run(createHook({ security: {}, ssr: { entry: 'entry-server.ts' } }))) as UserConfig).ssr).toEqual({ noExternal: [/^@xaendar\//, '@acme/ui'] });
    expect(((await run(createHook({ security: {} }))) as UserConfig).ssr).toBeUndefined();
  });
});

describe('createConfigHook() with compiler extensions', () => {
  const loaded = { extensions: [], registry: { isEmpty: false }, fingerprint: 'a@1:/a.js:1', sources: [] } as unknown as LoadedCompilerExtensions;

  it('loads the extensions of the project into the state, the listed ones resolved from where the commands run', async () => {
    vi.mocked(loadCompilerExtensions).mockClear().mockResolvedValueOnce(loaded);
    const state: ConfigState = { security: {}, compilerExtensionNames: ['@acme/ext', './local.js'] };
    await run(createHook(state));

    expect(loadCompilerExtensions).toHaveBeenCalledExactlyOnceWith(process.cwd(), { compilerExtensions: ['@acme/ext', './local.js'], configDir: process.cwd() });
    expect(state.extensions).toBe(loaded);
  });

  it('discovers the extensions of a library built from its own folder', async () => {
    vi.mocked(loadCompilerExtensions).mockClear().mockResolvedValueOnce(loaded);
    const state: ConfigState = { security: {}, library: LIBRARY };
    await run(createHook(state));

    expect(loadCompilerExtensions).toHaveBeenCalledExactlyOnceWith(LIBRARY.root, { compilerExtensions: undefined, configDir: process.cwd() });
  });

  it('fails when options are given for an extension the project does not load, telling to install the package for the i18n option', async () => {
    vi.mocked(loadCompilerExtensions).mockResolvedValue(loaded);

    await expect(run(createHook({ security: {}, extensionOptions: { '@xaendar/i18n': { locale: 'it' } } }))).rejects.toThrow('The i18n option of the plugin needs the package @xaendar/i18n');
    await expect(run(createHook({ security: {}, extensionOptions: { '@acme/ext': {} } }))).rejects.toThrow('The options of the compiler extension "@acme/ext" are given and the project loads none of that name');
  });

  it('accepts the options of the extensions the project loads, and none', async () => {
    const withExtension = { ...loaded, extensions: [{ name: '@xaendar/i18n' }] } as unknown as LoadedCompilerExtensions;
    vi.mocked(loadCompilerExtensions).mockResolvedValue(withExtension);

    await expect(run(createHook({ security: {}, extensionOptions: { '@xaendar/i18n': { locale: 'it' } } }))).resolves.toBeDefined();
    await expect(run(createHook({ security: {} }))).resolves.toBeDefined();
  });

  it('fails when an extension cannot be loaded, with the message of the loader in the error a command shows alone', async () => {
    vi.mocked(loadCompilerExtensions).mockRejectedValueOnce(new Error('Cannot load the compiler extension of x'));

    await expect(run(createHook({ security: {} }))).rejects.toThrow(new XaendarPluginError('Cannot load the compiler extension of x'));
  });

  it('reads the catalogs of a build holding every locale, once the extensions are loaded', async () => {
    vi.mocked(startI18nRuntime).mockClear();
    vi.mocked(loadCompilerExtensions).mockResolvedValue({ ...loaded, extensions: [{ name: '@xaendar/i18n' }] } as unknown as LoadedCompilerExtensions);
    const state: ConfigState = { security: {}, extensionOptions: { '@xaendar/i18n': {} } };
    const i18n = { mode: 'runtime', sourceLocale: 'en' } as const;

    expect(((await run(createHook(state, i18n))) as { define: Record<string, string> }).define['__XAENDAR_I18N__']).toBeUndefined();
    await run(createHook(state, { locale: 'it' }));

    expect(startI18nRuntime).toHaveBeenCalledExactlyOnceWith(state, i18n, process.cwd());
  });
});
