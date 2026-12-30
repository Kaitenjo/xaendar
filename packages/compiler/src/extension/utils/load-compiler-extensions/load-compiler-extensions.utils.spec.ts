import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { EMPTY_REGISTRY } from '../../../costants/empty-registry.constant';
import { clearCompilerExtensionsCache, loadCompilerExtensions } from './load-compiler-extensions.utils';

/**
 * Temporary directory holding the fixture projects.
 */
let root: string;

/**
 * Writes some files under the temporary directory, as JSON when they are not strings.
 *
 * @param files - The content of each file, by path relative to the temporary directory.
 */
function write(files: Record<string, unknown>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

/**
 * Sets the modification time of a file of the fixtures a minute later than any set before, so that the loader reads it as
 * another module.
 *
 * @param path - The path of the file relative to the temporary directory.
 */
let clock = Date.now();
function touch(path: string): void {
  clock += 60_000;
  const time = new Date(clock);
  utimesSync(`${root}/${path}`, time, time);
}

/**
 * The module of an extension with nothing but its name.
 *
 * @param name - The name of the extension.
 * @returns The source of the module.
 */
function extensionOf(name: string): string {
  return `export default { name: '${name}', apiVersion: 1 };\n`;
}

/**
 * The `package.json` of a package providing a compiler extension at `./compiler.js`.
 *
 * @param name - The name of the package.
 * @param fields - The other fields.
 * @returns The `package.json`.
 */
function packageOf(name: string, fields?: object): object {
  return Object.assign({ name, version: '2.1.0', xaendar: { compilerExtension: './compiler.js' } }, fields);
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-compiler-extensions-'))).replaceAll('\\', '/');
  write({
    'none/package.json': { name: 'none', dependencies: { plain: '^1.0.0' } },
    'none/node_modules/plain/package.json': { name: 'plain' },
    'app/package.json': { name: 'app', dependencies: { '@xaendar/zeta': '^1.0.0', '@xaendar/alpha': '^1.0.0' }, devDependencies: { '@xaendar/other': '^1.0.0' } },
    'app/node_modules/@xaendar/zeta/package.json': packageOf('@xaendar/zeta'),
    'app/node_modules/@xaendar/zeta/compiler.js': extensionOf('@xaendar/zeta'),
    'app/node_modules/@xaendar/alpha/package.json': packageOf('@xaendar/alpha', { version: undefined }),
    'app/node_modules/@xaendar/alpha/compiler.js': 'export default [{ name: \'@xaendar/alpha\', apiVersion: 1 }, { name: \'@xaendar/alpha-more\', apiVersion: 1 }];\n',
    'app/node_modules/@xaendar/other/package.json': { name: '@xaendar/other' },
    'app/tools/local.js': extensionOf('local'),
    'app/tools/named.js': 'export const extensions = { name: \'named\', apiVersion: 1 };\n'
  });
});

afterEach(() => {
  clearCompilerExtensionsCache();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('loadCompilerExtensions()', () => {
  it('gives a project with no extension the empty registry, always the same object', async () => {
    const loaded = await loadCompilerExtensions(`${root}/none`);

    expect(loaded).toEqual({ extensions: [], registry: EMPTY_REGISTRY, fingerprint: '', sources: [], unlisted: [] });
    expect(await loadCompilerExtensions(`${root}/none`)).toBe(loaded);
    expect(await loadCompilerExtensions(`${root}/nowhere`)).toBe(loaded);
  });

  it('loads the extensions of the dependencies sorted by the name of their package, an array giving each of its extensions', async () => {
    const { extensions, registry, fingerprint, sources } = await loadCompilerExtensions(`${root}/app`);

    expect(extensions.map(({ name }) => name)).toEqual(['@xaendar/alpha', '@xaendar/alpha-more', '@xaendar/zeta']);
    expect(registry.extensions).toEqual(extensions);
    expect(Object.isFrozen(extensions[0])).toBe(true);
    expect(sources).toEqual([
      { extension: '@xaendar/alpha', package: '@xaendar/alpha', version: '', file: `${root}/app/node_modules/@xaendar/alpha/compiler.js`, mtimeMs: statSync(`${root}/app/node_modules/@xaendar/alpha/compiler.js`).mtimeMs, listed: false },
      { extension: '@xaendar/alpha-more', package: '@xaendar/alpha', version: '', file: `${root}/app/node_modules/@xaendar/alpha/compiler.js`, mtimeMs: statSync(`${root}/app/node_modules/@xaendar/alpha/compiler.js`).mtimeMs, listed: false },
      { extension: '@xaendar/zeta', package: '@xaendar/zeta', version: '2.1.0', file: `${root}/app/node_modules/@xaendar/zeta/compiler.js`, mtimeMs: statSync(`${root}/app/node_modules/@xaendar/zeta/compiler.js`).mtimeMs, listed: false }
    ]);
    expect(fingerprint).toMatch(/^@xaendar\/alpha@:.*compiler\.js:\d+(\.\d+)?\|@xaendar\/zeta@2\.1\.0:/);
  });

  it('runs no code of the package of someone else the project does not list, and tells it', async () => {
    write({
      'trust/package.json': { name: 'trust', dependencies: { icons: '1' } },
      'trust/node_modules/icons/package.json': packageOf('icons', { dependencies: { inner: '1' } }),
      'trust/node_modules/icons/compiler.js': `globalThis.iconsRan = true;\n${extensionOf('icons')}`,
      // Beside the package depending on it alone, where the project does not reach it
      'trust/node_modules/icons/node_modules/inner/package.json': packageOf('inner'),
      'trust/node_modules/icons/node_modules/inner/compiler.js': extensionOf('inner'),
      'trust/tools/local.js': extensionOf('local')
    });
    expect(await loadCompilerExtensions(`${root}/trust`)).toEqual({ extensions: [], registry: EMPTY_REGISTRY, fingerprint: '', sources: [], unlisted: ['icons'] });

    const load = async (compilerExtensions: readonly string[]) => {
      const { extensions, unlisted } = await loadCompilerExtensions(`${root}/trust`, { compilerExtensions });
      return [extensions.map(({ name }) => name), unlisted];
    };
    expect(await load(['./tools/local.js'])).toEqual([['local'], ['icons']]);
    expect(globalThis).not.toHaveProperty('iconsRan');

    expect(await load(['./tools/local.js', 'icons'])).toEqual([['local', 'icons'], ['inner']]);
    expect(await load(['inner', 'icons'])).toEqual([['inner', 'icons'], []]);
    expect(globalThis).toHaveProperty('iconsRan', true);
    Reflect.deleteProperty(globalThis, 'iconsRan');
  });

  it('gives the same object, so the same registry, while the extensions do not change, and loads them again once a module is modified', async () => {
    write({ 'again/package.json': { name: 'again', dependencies: { '@xaendar/one': '1' } }, 'again/node_modules/@xaendar/one/package.json': packageOf('@xaendar/one'), 'again/node_modules/@xaendar/one/compiler.js': extensionOf('first') });
    const loaded = await loadCompilerExtensions(`${root}/again`);

    expect(loaded.extensions.map(({ name }) => name)).toEqual(['first']);
    expect(await loadCompilerExtensions(`${root}/again`)).toBe(loaded);

    write({ 'again/node_modules/@xaendar/one/compiler.js': extensionOf('second') });
    touch('again/node_modules/@xaendar/one/compiler.js');
    const reloaded = await loadCompilerExtensions(`${root}/again`);

    expect(reloaded).not.toBe(loaded);
    expect(reloaded.registry).not.toBe(loaded.registry);
    expect(reloaded.extensions.map(({ name }) => name)).toEqual(['second']);
  });

  it('loads the modules once when two calls ask for them at the same time', async () => {
    const [first, second] = await Promise.all([loadCompilerExtensions(`${root}/app`), loadCompilerExtensions(`${root}/app`)]);

    expect(second).toBe(first);
  });

  it('loads the listed extensions first, in the order they are written, and the ones of the dependencies after them', async () => {
    const { extensions, sources } = await loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['./tools/named.js', '@xaendar/zeta', './tools/local.js'] });

    expect(extensions.map(({ name }) => name)).toEqual(['named', '@xaendar/zeta', 'local', '@xaendar/alpha', '@xaendar/alpha-more']);
    expect(sources.map(({ listed, package: name }) => [listed, name])).toEqual([[true, undefined], [true, '@xaendar/zeta'], [true, undefined], [false, '@xaendar/alpha'], [false, '@xaendar/alpha']]);
    expect(sources[0].file).toBe(`${root}/app/tools/named.js`);
  });

  it('resolves the listed extensions against the folder of the xaendar.json, which is not always the one of the project', async () => {
    write({ 'work/xaendar.json': {}, 'work/lib/package.json': { name: 'lib' } });
    const { extensions } = await loadCompilerExtensions(`${root}/work/lib`, { compilerExtensions: ['@xaendar/zeta', './tools/local.js'], configDir: `${root}/app` });

    expect(extensions.map(({ name }) => name)).toEqual(['@xaendar/zeta', 'local']);
  });

  it('makes an extension of the signals a package.json declares, importing nothing, after the one of the package', async () => {
    write({
      'signals/package.json': { name: 'signals', dependencies: { '@xaendar/http': '1', '@xaendar/store': '1' } },
      'signals/node_modules/@xaendar/http/package.json': { name: '@xaendar/http', version: '1.2.0', xaendar: { signals: { functions: ['httpResource'] } } },
      'signals/node_modules/@xaendar/store/package.json': packageOf('@xaendar/store', { xaendar: { compilerExtension: './compiler.js', signals: { functions: ['store'], types: ['Store'] } } }),
      'signals/node_modules/@xaendar/store/compiler.js': extensionOf('@xaendar/store')
    });
    const { extensions, registry, sources } = await loadCompilerExtensions(`${root}/signals`);

    expect(extensions.map(({ name }) => name)).toEqual(['@xaendar/http/package.json', '@xaendar/store', '@xaendar/store/package.json']);
    expect(registry.signalModules.get('@xaendar/http')).toEqual(new Set(['httpResource']));
    expect(registry.signalModules.get('@xaendar/store')).toEqual(new Set(['store', 'Store']));
    expect(sources[0]).toEqual({ extension: '@xaendar/http/package.json', package: '@xaendar/http', version: '1.2.0', file: `${root}/signals/node_modules/@xaendar/http/package.json`, mtimeMs: expect.any(Number), listed: false });

    const listed = await loadCompilerExtensions(`${root}/signals`, { compilerExtensions: ['@xaendar/store'] });
    expect(listed.sources.map(({ extension, listed: isListed }) => [extension, isListed])).toEqual([['@xaendar/store', true], ['@xaendar/store/package.json', true], ['@xaendar/http/package.json', false]]);
  });

  it('fails naming the listed package or file it cannot find', async () => {
    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['./tools/nothing.js'] })).rejects.toThrow(`Cannot find the compiler extension ./tools/nothing.js (compilerExtensions of xaendar.json), ${root}/app/tools/nothing.js: write the path of its module relative to the folder of xaendar.json`);
    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['@xaendar/missing'] })).rejects.toThrow('Cannot find the compiler extension @xaendar/missing (compilerExtensions of xaendar.json): install the package, and declare its module in its package.json as "xaendar": { "compilerExtension": "./compiler.js" }');
    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['@xaendar/other'] })).rejects.toThrow('Cannot find the compiler extension @xaendar/other');
  });

  it('fails when two extensions share a name, naming where both come from', async () => {
    write({ 'dup/tools/zeta.js': extensionOf('@xaendar/zeta') });

    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['./tools/local.js', './tools/local.js'] })).rejects.toThrow(`The compiler extension "local" is provided twice, by ./tools/local.js (compilerExtensions of xaendar.json), ${root}/app/tools/local.js, and by ./tools/local.js (compilerExtensions of xaendar.json), ${root}/app/tools/local.js: list or install it once`);
    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: [`../dup/tools/zeta.js`] })).rejects.toThrow(`The compiler extension "@xaendar/zeta" is provided twice, by ../dup/tools/zeta.js (compilerExtensions of xaendar.json), ${root}/dup/tools/zeta.js, and by @xaendar/zeta (dependency), ${root}/app/node_modules/@xaendar/zeta/compiler.js`);
  });

  it('fails naming the package whose module cannot be imported, exports nothing or exports something that is no extension', async () => {
    write({
      'bad/package.json': { name: 'bad', dependencies: { '@xaendar/bad-throws': '1' } },
      'bad/node_modules/@xaendar/bad-throws/package.json': packageOf('@xaendar/bad-throws'),
      'bad/node_modules/@xaendar/bad-throws/compiler.js': 'throw new Error(\'no luck\');\n'
    });
    await expect(loadCompilerExtensions(`${root}/bad`)).rejects.toThrow(`Cannot load the compiler extension of @xaendar/bad-throws (dependency), ${root}/bad/node_modules/@xaendar/bad-throws/compiler.js: no luck`);

    write({ 'bad/node_modules/@xaendar/bad-throws/compiler.js': 'export const other = 1;\n' });
    touch('bad/node_modules/@xaendar/bad-throws/compiler.js');
    await expect(loadCompilerExtensions(`${root}/bad`)).rejects.toThrow('The compiler extension of @xaendar/bad-throws (dependency), ' + `${root}/bad/node_modules/@xaendar/bad-throws/compiler.js, exports none: export default defineExtension(`);

    const cases: Array<[string, string]> = [['null', '[null]'], ['a number', '3'], ['an array', '[[]]'], ['an object with no name', '{ apiVersion: 1 }'], ['a name that is no string', '{ name: 1, apiVersion: 1 }'], ['no apiVersion', '{ name: \'x\' }']];
    for (const [, source] of cases) {
      write({ 'bad/node_modules/@xaendar/bad-throws/compiler.js': `export default ${source};\n` });
      touch('bad/node_modules/@xaendar/bad-throws/compiler.js');
      await expect(loadCompilerExtensions(`${root}/bad`)).rejects.toThrow(/is not valid: (null|an array|a value of type \w+) is not a compiler extension, which has a name and an apiVersion/);
    }
  });

  it('fails on an extension written for another API of the compiler, or one the registry rejects, naming the package', async () => {
    write({
      'api/package.json': { name: 'api', dependencies: { '@xaendar/bad-api': '1' } },
      'api/node_modules/@xaendar/bad-api/package.json': packageOf('@xaendar/bad-api'),
      'api/node_modules/@xaendar/bad-api/compiler.js': 'export default { name: \'@xaendar/bad-api\', apiVersion: 99 };\n'
    });
    await expect(loadCompilerExtensions(`${root}/api`)).rejects.toThrow(`The compiler extension of @xaendar/bad-api (dependency), ${root}/api/node_modules/@xaendar/bad-api/compiler.js, is not valid: Extension "@xaendar/bad-api" is written for the API 99 of the compiler`);

    write({ 'api/node_modules/@xaendar/bad-api/compiler.js': 'export default { name: \'@xaendar/bad-api\', apiVersion: 1, lexer: { blocks: [{ keyword: \'shout\' }] } };\n' });
    touch('api/node_modules/@xaendar/bad-api/compiler.js');
    await expect(loadCompilerExtensions(`${root}/api`)).rejects.toThrow('@xaendar/bad-api (dependency)');
  });

  it('fails when the extensions cannot be used together', async () => {
    const block = (name: string) => `export default { name: '${name}', apiVersion: 1, lexer: { blocks: [{ keyword: 'shout' }] }, typeCheck: { shout: () => [] }, clientGenerator: { shout: async () => ({ code: [] }) } };\n`;
    write({
      'both/package.json': { name: 'both', dependencies: { '@xaendar/a': '1', '@xaendar/b': '1' } },
      'both/node_modules/@xaendar/a/package.json': packageOf('@xaendar/a'),
      'both/node_modules/@xaendar/a/compiler.js': block('@xaendar/a'),
      'both/node_modules/@xaendar/b/package.json': packageOf('@xaendar/b'),
      'both/node_modules/@xaendar/b/compiler.js': block('@xaendar/b')
    });

    await expect(loadCompilerExtensions(`${root}/both`)).rejects.toThrow('The compiler extensions of the project cannot be used together: ');
  });

  it('does not keep a failure: it loads the modules again when called once they are fixed', async () => {
    write({ 'fix/package.json': { name: 'fix', dependencies: { '@xaendar/one': '1' } }, 'fix/node_modules/@xaendar/one/package.json': packageOf('@xaendar/one'), 'fix/node_modules/@xaendar/one/compiler.js': 'export default 3;\n' });
    await expect(loadCompilerExtensions(`${root}/fix`)).rejects.toThrow('is not valid');

    write({ 'fix/node_modules/@xaendar/one/compiler.js': extensionOf('fixed') });
    touch('fix/node_modules/@xaendar/one/compiler.js');

    expect((await loadCompilerExtensions(`${root}/fix`)).extensions.map(({ name }) => name)).toEqual(['fixed']);
  });
});

describe('clearCompilerExtensionsCache()', () => {
  it('makes the next call load the extensions again', async () => {
    const loaded = await loadCompilerExtensions(`${root}/app`);
    clearCompilerExtensionsCache();

    const again = await loadCompilerExtensions(`${root}/app`);
    expect(again).not.toBe(loaded);
    expect(again.registry).not.toBe(loaded.registry);
  });
});
