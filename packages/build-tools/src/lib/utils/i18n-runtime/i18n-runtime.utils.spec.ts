import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { I18nRuntimeOptions } from '../../types/i18n-runtime-options.type';
import type { I18nRuntimeState } from '../../types/i18n-runtime-state.type';
import { findPathLocale, reloadCatalogs, startI18nRuntime, toLocaleBases } from './i18n-runtime.utils';

/**
 * The folder of the projects: `app` depends on `@xaendar/i18n`, `old` on one naming no message, `bare` on none.
 */
let root: string;

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-i18n-runtime-')));
  const compiler = {
    app: 'export { default, compileCatalog, nameMessages } from \'@xaendar/i18n/compiler\';\n',
    old: 'export { default, compileCatalog } from \'@xaendar/i18n/compiler\';\n'
  };
  for (const [name, content] of Object.entries(compiler)) {
    const folder = join(root, name, 'node_modules/@xaendar/i18n');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(root, name, 'package.json'), JSON.stringify({ name, dependencies: { '@xaendar/i18n': '^1.0.0' } }));
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: '@xaendar/i18n', version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } }));
    writeFileSync(join(folder, 'compiler.js'), content);
  }
  mkdirSync(join(root, 'bare'));
  writeFileSync(join(root, 'bare', 'package.json'), JSON.stringify({ name: 'bare' }));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * Prepares a build of the project holding every locale.
 *
 * @param options - The option of the plugin, but its mode and its source locale.
 * @param project - The project.
 * @returns The state of the plugin.
 */
async function start(options: Partial<I18nRuntimeOptions>, project = 'app') {
  const state: { extensionOptions?: Readonly<Record<string, unknown>>, i18nRuntime?: I18nRuntimeState } = { extensionOptions: { other: 1 } };
  await startI18nRuntime(state, { mode: 'runtime', sourceLocale: 'EN', ...options }, join(root, project));
  return state;
}

describe('startI18nRuntime()', () => {
  it('compiles the catalogs, and gives the extension the ones the application loads', async () => {
    const { i18nRuntime, extensionOptions } = await start({ catalogs: { 'pt-br': { hi: 'Olá, {name}' }, it: JSON.parse('{ "__proto__": "Ciao" }') as Record<string, string> }, files: { it: [join(root, 'app', 'it.json')], 'pt-br': [join(root, 'app', 'br.json'), join(root, 'app', 'it.json')] }, missing: 'error' });
    const names = (extensionOptions as Record<string, { readonly names: Readonly<Record<string, string>> }>)['@xaendar/i18n'].names;

    expect(i18nRuntime!.sourceLocale).toBe('en');
    expect(i18nRuntime!.locales).toEqual(['en', 'pt-BR', 'it']);
    expect([...i18nRuntime!.catalogs]).toEqual([['pt-BR', `{"${names.hi}":["Olá, ",["name"]]}`], ['it', `{"${Object.entries(names)[0][1]}":"Ciao"}`]]);
    expect(Object.keys(names)).toEqual(['__proto__', 'hi']);
    expect([...i18nRuntime!.files]).toEqual(['it.json', 'br.json'].map(file => join(root, 'app', file).replaceAll('\\', '/')));
    expect(extensionOptions).toEqual({ other: 1, '@xaendar/i18n': { mode: 'runtime', sourceLocale: 'en', catalogs: { 'pt-BR': { hi: 'Olá, {name}' }, it: expect.any(Object) }, names, missing: 'error' } });
  });

  it('holds the source locale alone without catalogs', async () => {
    const { i18nRuntime } = await start({});

    expect(i18nRuntime!.locales).toEqual(['en']);
    expect(i18nRuntime!.catalogs.size).toBe(0);
    expect(i18nRuntime!.files.size).toBe(0);
  });

  it('asks for the messages shown before their translations, the other locales staying', async () => {
    const { i18nRuntime, extensionOptions } = await start({ catalogs: { it: {} }, pseudo: true });

    expect(i18nRuntime!.locales).toEqual(['en', 'it']);
    expect(extensionOptions).toMatchObject({ '@xaendar/i18n': { mode: 'runtime', pseudo: true } });
  });

  it('fails for a catalog that cannot be compiled, naming its files, or its locale without one', async () => {
    await expect(start({ catalogs: { it: { hi: 'Ciao {' } }, files: { fr: ['fr.json'], it: [resolve('locale/ch.json'), 'locale/it.json'] } })).rejects.toThrow(/^Cannot read locale\/ch\.json, locale\/it\.json: .*hi/s);
    await expect(start({ catalogs: { it: { hi: 'Ciao {' } } })).rejects.toThrow('Cannot read the catalog of it: ');
    await expect(start({ catalogs: { it: { hi: 'Ciao {' } } })).rejects.toBeInstanceOf(XaendarPluginError);
  });

  it('fails with the message of the function reading them', async () => {
    const error = await start({ catalogs: () => { throw new Error('it.json is not a catalog'); } }).catch((reason: unknown) => reason);

    expect(error).toEqual(new XaendarPluginError('it.json is not a catalog'));
  });

  it('fails for a locale that is no language tag', async () => {
    await expect(start({ sourceLocale: 'not_a_tag' })).rejects.toThrow('The i18n option of the plugin has the locale "not_a_tag"');
    await expect(start({ catalogs: { x_y: {} } })).rejects.toThrow('the locale "x_y"');
  });

  it('fails when the project has no package compiling the catalogs', async () => {
    await expect(start({}, 'bare')).rejects.toThrow('The package @xaendar/i18n of the project compiles no catalog');
    await expect(start({}, 'old')).rejects.toThrow(/of the project, .*compiler\.js, compiles no catalog/);
  });
});

describe('reloadCatalogs()', () => {
  it('reads the catalogs again, keeping the ones before when one cannot be', async () => {
    const catalogs = vi.fn(() => ({ it: { hi: 'Ciao' } }));
    const state = await start({ catalogs });
    const runtime = state.i18nRuntime!;
    const names = runtime.nameMessages({ it: { hi: 'Ciao' } });
    catalogs.mockReturnValue({ it: { hi: 'Salve' } });

    reloadCatalogs(state, runtime);
    expect(runtime.catalogs.get('it')).toBe(JSON.stringify({ [names.hi]: 'Salve' }));
    expect(state.extensionOptions).toMatchObject({ '@xaendar/i18n': { catalogs: { it: { hi: 'Salve' } }, names } });

    catalogs.mockReturnValue({ it: { hi: '{' } });
    expect(() => reloadCatalogs(state, runtime)).toThrow(XaendarPluginError);
    expect(runtime.catalogs.get('it')).toBe(JSON.stringify({ [names.hi]: 'Salve' }));
  });
});

describe('toLocaleBases()', () => {
  it('puts each locale below the base', () => {
    expect(toLocaleBases(['en', 'it'], '/')).toEqual({ en: '/en/', it: '/it/' });
    expect(toLocaleBases(['it'], 'https://cdn.example.com/app/')).toEqual({ it: '/app/it/' });
  });

  it('refuses a relative base', () => {
    expect(() => toLocaleBases(['en'], './')).toThrow(XaendarPluginError);
    expect(() => toLocaleBases(['en'], '')).toThrow('The base of the project, "", is relative');
  });
});

describe('findPathLocale()', () => {
  it('finds the locale a path is below', () => {
    const bases = { en: '/en/', 'en-GB': '/en-GB/' };

    expect(findPathLocale(bases, '/en-GB/about')).toBe('en-GB');
    expect(findPathLocale(bases, '/en/')).toBe('en');
    expect(findPathLocale(bases, '/en')).toBeUndefined();
  });
});
