import { findPackageLibraries, loadCompilerExtensions, type LoadedCompilerExtensions, type PackageLibrary } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Features } from 'lightningcss';
import type { UserConfig } from 'vite';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@xaendar/compiler', async (importOriginal) => ({
  ...await importOriginal<typeof import('@xaendar/compiler')>(),
  findPackageLibraries: vi.fn(),
  loadCompilerExtensions: vi.fn(async () => ({ extensions: [], registry: { isEmpty: true }, fingerprint: '', sources: [] }))
}));

vi.mock('../../utils/i18n-runtime/i18n-runtime.utils', () => ({ startI18nRuntime: vi.fn() }));

import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import { startI18nRuntime } from '../../utils/i18n-runtime/i18n-runtime.utils';
import { toPosixPath } from '../../utils/path/path.utils';
import { createConfigHook } from './config';

/**
 * Runs the hook as Vite does, without the parameters it does not read.
 */
const run = (hook: ReturnType<typeof createConfigHook>, mode = 'development') => (hook as unknown as (config: object, env: { mode: string }) => Promise<unknown>)({}, { mode });

/**
 * The security the runtime applies with the defaults of xaendar.json.
 */
const DEFAULT_SECURITY = '{"urls":"remove","resourceUrls":"remove","trustedOrigins":[],"rejectUnsafeBindings":true}';

/**
 * A library of the workspace, resolved.
 */
const LIBRARY = { name: '@acme/ui', root: '/ws/libraries/ui', entry: '/ws/libraries/ui/src/public-api.ts', ssr: false, customElements: [] };

describe('createConfigHook()', () => {
  it('sets the application type to custom when the plugin renders on the server', async () => {
    expect(await run(createConfigHook({ security: {}, ssr: { entry: 'entry-server.ts' } }))).toEqual({ appType: 'custom', ssr: { noExternal: [/^@xaendar\//] }, define: { __XAENDAR_DEV__: 'true', __XAENDAR_HYDRATION__: 'true', __XAENDAR_SECURITY__: DEFAULT_SECURITY } });
  });

  it('turns the hydration of core off when the plugin does not render on the server', async () => {
    expect(await run(createConfigHook({ security: {} }))).toEqual({ define: { __XAENDAR_DEV__: 'true', __XAENDAR_HYDRATION__: 'false', __XAENDAR_SECURITY__: DEFAULT_SECURITY } });
    // the public origin of the site, when the project declares one
    expect(((await run(createConfigHook({ security: {}, ssr: { entry: 'entry-server.ts', origin: 'https://example.com' } }))) as { define: Record<string, string> }).define['__XAENDAR_ORIGIN__']).toBe('"https://example.com"');
  });

  it('turns the checks of development of core off in the mode production', async () => {
    expect(await run(createConfigHook({ security: {} }), 'production')).toEqual({ define: { __XAENDAR_DEV__: 'false', __XAENDAR_HYDRATION__: 'false', __XAENDAR_SECURITY__: DEFAULT_SECURITY } });
  });

  it('adds the devtools to a dev server alone, optimizing the entries of the runtime with the application', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'xaendar-config-'));
    vi.spyOn(process, 'cwd').mockReturnValue(cwd);
    mkdirSync(join(cwd, 'node_modules/@xaendar/core'), { recursive: true });
    mkdirSync(join(cwd, 'node_modules/@xaendar/di'), { recursive: true });
    const start = async (mode: string, command: string): Promise<[boolean | undefined, object | undefined]> => {
      const state = { security: {}, devtools: true };
      const config = await (createConfigHook(state) as unknown as (config: object, env: object) => Promise<UserConfig>)({}, { mode, command });
      return [state.devtools, config.optimizeDeps];
    };
    try {
      expect(await start('development', 'serve')).toEqual([true, { include: ['@xaendar/core/devtools', '@xaendar/di/devtools'], exclude: ['@xaendar/devtools'] }]);
      expect(await start('development', 'build')).toEqual([false, undefined]);
      expect(await start('production', 'serve')).toEqual([false, undefined]);

      // The packages of a project with libraries are not optimized
      vi.mocked(findPackageLibraries).mockReturnValueOnce([{ root: '/lib', manifest: { name: '@acme/ui', exports: { '.': {} } } } as unknown as PackageLibrary]);
      const [, optimizeDeps] = await start('development', 'serve');
      expect(optimizeDeps).toEqual({ include: ['@acme/ui', '@xaendar/di/devtools'], exclude: expect.arrayContaining(['@xaendar/core', '@xaendar/devtools']) });
    } finally {
      vi.mocked(process.cwd).mockRestore();
      rmSync(cwd, { recursive: true });
    }
  });

  it('leads the names of the libraries of the workspace to their sources', async () => {
    const config = await run(createConfigHook({ security: {}, libraries: [LIBRARY] })) as { resolve: { alias: Array<{ find: RegExp, replacement: string }> } };

    expect(config.resolve.alias.map(({ find, replacement }) => [find.source, replacement])).toEqual([
      ['^@acme\\/ui$', '/ws/libraries/ui/src/public-api.ts'],
      ['^@acme\\/ui\\/(.*)$', '/ws/libraries/ui/src/$1']
    ]);
    expect(await run(createConfigHook({ security: {}, ssr: { entry: 'entry-server.ts' }, libraries: [LIBRARY] }))).toMatchObject({ appType: 'custom', resolve: { alias: expect.any(Array) } });
  });

  it('defines the locale, the direction and the base of a build in a locale, and describes its page', async () => {
    const state = { security: {}, i18n: { locale: 'ar' } } as Parameters<typeof createConfigHook>[0];
    const hook = createConfigHook(state) as unknown as (config: object, env: { mode: string }) => Promise<{ define: Record<string, string> }>;

    expect((await hook({ base: '/app/ar/' }, { mode: 'production' })).define['__XAENDAR_I18N__']).toBe('{"locale":"ar","dir":"rtl","base":"/app/ar/"}');
    expect(state.localeHtml).toEqual({ lang: 'ar', dir: 'rtl', base: '/app/ar/' });
    expect((await hook({}, { mode: 'development' })).define['__XAENDAR_I18N__']).toBe('{"locale":"ar","dir":"rtl","base":"/"}');
    expect(state.localeHtml).toEqual({ lang: 'ar', dir: 'rtl', base: undefined });
  });

  it('defines no locale without the i18n option', async () => {
    const state = { security: {} } as Parameters<typeof createConfigHook>[0];

    expect(((await run(createConfigHook(state))) as { define: Record<string, string> }).define['__XAENDAR_I18N__']).toBeUndefined();
    expect(state.localeHtml).toBeUndefined();
  });

  it('fails for a locale that is no language tag', async () => {
    await expect(run(createConfigHook({ security: {}, i18n: { locale: 'not_a_tag' } }))).rejects.toThrow('The i18n option of the plugin has the locale "not_a_tag"');
  });

  it('finds the files of the design tokens, each once, and keeps light-dark() as the project writes it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'xaendar-config-'));
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    writeFileSync(join(dir, 'tokens.css'), '');
    try {
      const state: Parameters<typeof createConfigHook>[0] = { security: {}, tokens: ['tokens.css', './tokens.css'] };
      const hook = createConfigHook(state) as unknown as (config: UserConfig, env: object) => Promise<UserConfig>;

      expect((await hook({}, {})).css).toEqual({ lightningcss: { exclude: Features.LightDark } });
      expect(state.tokenFiles).toEqual([toPosixPath(join(dir, 'tokens.css'))]);
      expect((await hook({ css: { lightningcss: { exclude: Features.Nesting } } }, {})).css).toEqual({ lightningcss: { exclude: Features.LightDark | Features.Nesting } });

      state.tokens = ['@acme/ui/tokens.css'];
      const failure = run(createConfigHook(state));
      await expect(failure).rejects.toThrow(XaendarPluginError);
      await expect(failure).rejects.toThrow('Cannot find @acme/ui/tokens.css, which tokens of xaendar.json lists');
    } finally {
      vi.mocked(process.cwd).mockRestore();
      rmSync(dir, { recursive: true });
    }
  });

  it('sets nothing else otherwise', async () => {
    expect(await run(createConfigHook({ security: {}, libraries: [] }))).toEqual({ define: { __XAENDAR_DEV__: 'true', __XAENDAR_HYDRATION__: 'false', __XAENDAR_SECURITY__: DEFAULT_SECURITY } });
  });
});

describe('createConfigHook() with compiled libraries', () => {
  const library = { manifest: { name: '@acme/ui', selectors: [], exports: { '.': {} } } } as unknown as PackageLibrary;

  it('shares the packages of Xaendar with the compiled libraries the project depends on, and optimizes their modules', async () => {
    vi.mocked(findPackageLibraries).mockReturnValue([library]);
    const state: Parameters<typeof createConfigHook>[0] = { security: {} };
    const config = await run(createConfigHook(state)) as UserConfig;

    expect(findPackageLibraries).toHaveBeenCalledWith(process.cwd());
    expect(state.packageLibraries).toEqual([library]);
    expect(config.resolve?.dedupe).toContain('@xaendar/core');
    expect(config.optimizeDeps).toEqual({ include: ['@acme/ui'], exclude: expect.arrayContaining(['@xaendar/core']) });
  });

  it('reads the compiled libraries of a library built from its own package.json, not from the folder Vite is launched from', async () => {
    vi.mocked(findPackageLibraries).mockClear().mockReturnValue([library]);
    const state: Parameters<typeof createConfigHook>[0] = { security: {}, libraries: [LIBRARY], library: LIBRARY };
    await run(createConfigHook(state));

    expect(findPackageLibraries).toHaveBeenCalledExactlyOnceWith(LIBRARY.root);
    expect(state.packageLibraries).toEqual([library]);
  });

  it('keeps the aliases of the libraries of the workspace beside them', async () => {
    vi.mocked(findPackageLibraries).mockReturnValue([library]);
    const config = await run(createConfigHook({ security: {}, ssr: { entry: 'entry-server.ts' }, libraries: [LIBRARY] })) as UserConfig;

    expect(config).toMatchObject({ appType: 'custom', resolve: { alias: expect.any(Array), dedupe: expect.any(Array) } });
  });

  it('bundles the compiled libraries with the packages of Xaendar into the code of the server, which would import a second copy of core', async () => {
    vi.mocked(findPackageLibraries).mockReturnValue([library]);

    expect(((await run(createConfigHook({ security: {}, ssr: { entry: 'entry-server.ts' } }))) as UserConfig).ssr).toEqual({ noExternal: [/^@xaendar\//, '@acme/ui'] });
    expect(((await run(createConfigHook({ security: {} }))) as UserConfig).ssr).toBeUndefined();
  });
});

describe('createConfigHook() with compiler extensions', () => {
  const loaded = { extensions: [], registry: { isEmpty: false }, fingerprint: 'a@1:/a.js:1', sources: [] } as unknown as LoadedCompilerExtensions;

  it('loads the extensions of the project into the state, the listed ones resolved from where the commands run', async () => {
    vi.mocked(loadCompilerExtensions).mockClear().mockResolvedValueOnce(loaded);
    const state: Parameters<typeof createConfigHook>[0] = { security: {}, compilerExtensionNames: ['@acme/ext', './local.js'] };
    await run(createConfigHook(state));

    expect(loadCompilerExtensions).toHaveBeenCalledExactlyOnceWith(process.cwd(), { compilerExtensions: ['@acme/ext', './local.js'], configDir: process.cwd() });
    expect(state.extensions).toBe(loaded);
  });

  it('discovers the extensions of a library built from its own folder', async () => {
    vi.mocked(loadCompilerExtensions).mockClear().mockResolvedValueOnce(loaded);
    const state: Parameters<typeof createConfigHook>[0] = { security: {}, library: LIBRARY };
    await run(createConfigHook(state));

    expect(loadCompilerExtensions).toHaveBeenCalledExactlyOnceWith(LIBRARY.root, { compilerExtensions: undefined, configDir: process.cwd() });
  });

  it('fails when options are given for an extension the project does not load, telling to install the package for the i18n option', async () => {
    vi.mocked(loadCompilerExtensions).mockResolvedValue(loaded);

    await expect(run(createConfigHook({ security: {}, extensionOptions: { '@xaendar/i18n': { locale: 'it' } } }))).rejects.toThrow('The i18n option of the plugin needs the package @xaendar/i18n');
    await expect(run(createConfigHook({ security: {}, extensionOptions: { '@acme/ext': {} } }))).rejects.toThrow('The options of the compiler extension "@acme/ext" are given and the project loads none of that name');
  });

  it('accepts the options of the extensions the project loads, and none', async () => {
    const withExtension = { ...loaded, extensions: [{ name: '@xaendar/i18n' }] } as unknown as LoadedCompilerExtensions;
    vi.mocked(loadCompilerExtensions).mockResolvedValue(withExtension);

    await expect(run(createConfigHook({ security: {}, extensionOptions: { '@xaendar/i18n': { locale: 'it' } } }))).resolves.toBeDefined();
    await expect(run(createConfigHook({ security: {} }))).resolves.toBeDefined();
  });

  it('fails when an extension cannot be loaded, with the message of the loader in the error a command shows alone', async () => {
    vi.mocked(loadCompilerExtensions).mockRejectedValueOnce(new Error('Cannot load the compiler extension of x'));

    await expect(run(createConfigHook({ security: {} }))).rejects.toThrow(new XaendarPluginError('Cannot load the compiler extension of x'));
  });

  it('reads the catalogs of a build holding every locale, once the extensions are loaded', async () => {
    vi.mocked(startI18nRuntime).mockClear();
    vi.mocked(loadCompilerExtensions).mockResolvedValue({ ...loaded, extensions: [{ name: '@xaendar/i18n' }] } as unknown as LoadedCompilerExtensions);
    const state: Parameters<typeof createConfigHook>[0] = { security: {}, extensionOptions: { '@xaendar/i18n': {} } };
    const i18n = { mode: 'runtime', sourceLocale: 'en' } as const;

    expect(((await run(createConfigHook(state, i18n))) as { define: Record<string, string> }).define['__XAENDAR_I18N__']).toBeUndefined();
    await run(createConfigHook(state, { locale: 'it' }));

    expect(startI18nRuntime).toHaveBeenCalledExactlyOnceWith(state, i18n, process.cwd());
  });
});
