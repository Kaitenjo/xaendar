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
    'app/package.json': { name: 'app', dependencies: { '@acme/zeta': '^1.0.0', '@acme/alpha': '^1.0.0' }, devDependencies: { '@acme/other': '^1.0.0' } },
    'app/node_modules/@acme/zeta/package.json': packageOf('@acme/zeta'),
    'app/node_modules/@acme/zeta/compiler.js': extensionOf('@acme/zeta'),
    'app/node_modules/@acme/alpha/package.json': packageOf('@acme/alpha', { version: undefined }),
    'app/node_modules/@acme/alpha/compiler.js': 'export default [{ name: \'@acme/alpha\', apiVersion: 1 }, { name: \'@acme/alpha-more\', apiVersion: 1 }];\n',
    'app/node_modules/@acme/other/package.json': { name: '@acme/other' },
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

    expect(loaded).toEqual({ extensions: [], registry: EMPTY_REGISTRY, fingerprint: '', sources: [] });
    expect(await loadCompilerExtensions(`${root}/none`)).toBe(loaded);
    expect(await loadCompilerExtensions(`${root}/nowhere`)).toBe(loaded);
  });

  it('loads the extensions of the dependencies sorted by the name of their package, an array giving each of its extensions', async () => {
    const { extensions, registry, fingerprint, sources } = await loadCompilerExtensions(`${root}/app`);

    expect(extensions.map(({ name }) => name)).toEqual(['@acme/alpha', '@acme/alpha-more', '@acme/zeta']);
    expect(registry.extensions).toEqual(extensions);
    expect(Object.isFrozen(extensions[0])).toBe(true);
    expect(sources).toEqual([
      { extension: '@acme/alpha', package: '@acme/alpha', version: '', file: `${root}/app/node_modules/@acme/alpha/compiler.js`, mtimeMs: statSync(`${root}/app/node_modules/@acme/alpha/compiler.js`).mtimeMs, listed: false },
      { extension: '@acme/alpha-more', package: '@acme/alpha', version: '', file: `${root}/app/node_modules/@acme/alpha/compiler.js`, mtimeMs: statSync(`${root}/app/node_modules/@acme/alpha/compiler.js`).mtimeMs, listed: false },
      { extension: '@acme/zeta', package: '@acme/zeta', version: '2.1.0', file: `${root}/app/node_modules/@acme/zeta/compiler.js`, mtimeMs: statSync(`${root}/app/node_modules/@acme/zeta/compiler.js`).mtimeMs, listed: false }
    ]);
    expect(fingerprint).toMatch(/^@acme\/alpha@:.*compiler\.js:\d+(\.\d+)?\|@acme\/zeta@2\.1\.0:/);
  });

  it('gives the same object, so the same registry, while the extensions do not change, and loads them again once a module is modified', async () => {
    write({ 'again/package.json': { name: 'again', dependencies: { '@acme/one': '1' } }, 'again/node_modules/@acme/one/package.json': packageOf('@acme/one'), 'again/node_modules/@acme/one/compiler.js': extensionOf('first') });
    const loaded = await loadCompilerExtensions(`${root}/again`);

    expect(loaded.extensions.map(({ name }) => name)).toEqual(['first']);
    expect(await loadCompilerExtensions(`${root}/again`)).toBe(loaded);

    write({ 'again/node_modules/@acme/one/compiler.js': extensionOf('second') });
    touch('again/node_modules/@acme/one/compiler.js');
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
    const { extensions, sources } = await loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['./tools/named.js', '@acme/zeta', './tools/local.js'] });

    expect(extensions.map(({ name }) => name)).toEqual(['named', '@acme/zeta', 'local', '@acme/alpha', '@acme/alpha-more']);
    expect(sources.map(({ listed, package: name }) => [listed, name])).toEqual([[true, undefined], [true, '@acme/zeta'], [true, undefined], [false, '@acme/alpha'], [false, '@acme/alpha']]);
    expect(sources[0].file).toBe(`${root}/app/tools/named.js`);
  });

  it('resolves the listed extensions against the folder of the xaendar.json, which is not always the one of the project', async () => {
    write({ 'work/xaendar.json': {}, 'work/lib/package.json': { name: 'lib' } });
    const { extensions } = await loadCompilerExtensions(`${root}/work/lib`, { compilerExtensions: ['@acme/zeta', './tools/local.js'], configDir: `${root}/app` });

    expect(extensions.map(({ name }) => name)).toEqual(['@acme/zeta', 'local']);
  });

  it('makes an extension of the signals a package.json declares, importing nothing, after the one of the package', async () => {
    write({
      'signals/package.json': { name: 'signals', dependencies: { '@acme/http': '1', '@acme/store': '1' } },
      'signals/node_modules/@acme/http/package.json': { name: '@acme/http', version: '1.2.0', xaendar: { signals: { functions: ['httpResource'] } } },
      'signals/node_modules/@acme/store/package.json': packageOf('@acme/store', { xaendar: { compilerExtension: './compiler.js', signals: { functions: ['store'], types: ['Store'] } } }),
      'signals/node_modules/@acme/store/compiler.js': extensionOf('@acme/store')
    });
    const { extensions, registry, sources } = await loadCompilerExtensions(`${root}/signals`);

    expect(extensions.map(({ name }) => name)).toEqual(['@acme/http/package.json', '@acme/store', '@acme/store/package.json']);
    expect(registry.signalModules.get('@acme/http')).toEqual(new Set(['httpResource']));
    expect(registry.signalModules.get('@acme/store')).toEqual(new Set(['store', 'Store']));
    expect(sources[0]).toEqual({ extension: '@acme/http/package.json', package: '@acme/http', version: '1.2.0', file: `${root}/signals/node_modules/@acme/http/package.json`, mtimeMs: expect.any(Number), listed: false });

    const listed = await loadCompilerExtensions(`${root}/signals`, { compilerExtensions: ['@acme/store'] });
    expect(listed.sources.map(({ extension, listed: isListed }) => [extension, isListed])).toEqual([['@acme/store', true], ['@acme/store/package.json', true], ['@acme/http/package.json', false]]);
  });

  it('fails naming the listed package or file it cannot find', async () => {
    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['./tools/nothing.js'] })).rejects.toThrow(`Cannot find the compiler extension ./tools/nothing.js (compilerExtensions of xaendar.json), ${root}/app/tools/nothing.js: write the path of its module relative to the folder of xaendar.json`);
    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['@acme/missing'] })).rejects.toThrow('Cannot find the compiler extension @acme/missing (compilerExtensions of xaendar.json): install the package, and declare its module in its package.json as "xaendar": { "compilerExtension": "./compiler.js" }');
    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['@acme/other'] })).rejects.toThrow('Cannot find the compiler extension @acme/other');
  });

  it('fails when two extensions share a name, naming where both come from', async () => {
    write({ 'dup/tools/zeta.js': extensionOf('@acme/zeta') });

    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: ['./tools/local.js', './tools/local.js'] })).rejects.toThrow(`The compiler extension "local" is provided twice, by ./tools/local.js (compilerExtensions of xaendar.json), ${root}/app/tools/local.js, and by ./tools/local.js (compilerExtensions of xaendar.json), ${root}/app/tools/local.js: list or install it once`);
    await expect(loadCompilerExtensions(`${root}/app`, { compilerExtensions: [`../dup/tools/zeta.js`] })).rejects.toThrow(`The compiler extension "@acme/zeta" is provided twice, by ../dup/tools/zeta.js (compilerExtensions of xaendar.json), ${root}/dup/tools/zeta.js, and by @acme/zeta (dependency), ${root}/app/node_modules/@acme/zeta/compiler.js`);
  });

  it('fails naming the package whose module cannot be imported, exports nothing or exports something that is no extension', async () => {
    write({
      'bad/package.json': { name: 'bad', dependencies: { '@bad/throws': '1' } },
      'bad/node_modules/@bad/throws/package.json': packageOf('@bad/throws'),
      'bad/node_modules/@bad/throws/compiler.js': 'throw new Error(\'no luck\');\n'
    });
    await expect(loadCompilerExtensions(`${root}/bad`)).rejects.toThrow(`Cannot load the compiler extension of @bad/throws (dependency), ${root}/bad/node_modules/@bad/throws/compiler.js: no luck`);

    write({ 'bad/node_modules/@bad/throws/compiler.js': 'export const other = 1;\n' });
    touch('bad/node_modules/@bad/throws/compiler.js');
    await expect(loadCompilerExtensions(`${root}/bad`)).rejects.toThrow('The compiler extension of @bad/throws (dependency), ' + `${root}/bad/node_modules/@bad/throws/compiler.js, exports none: export default defineExtension(`);

    const cases: Array<[string, string]> = [['null', '[null]'], ['a number', '3'], ['an array', '[[]]'], ['an object with no name', '{ apiVersion: 1 }'], ['a name that is no string', '{ name: 1, apiVersion: 1 }'], ['no apiVersion', '{ name: \'x\' }']];
    for (const [, source] of cases) {
      write({ 'bad/node_modules/@bad/throws/compiler.js': `export default ${source};\n` });
      touch('bad/node_modules/@bad/throws/compiler.js');
      await expect(loadCompilerExtensions(`${root}/bad`)).rejects.toThrow(/is not valid: (null|an array|a value of type \w+) is not a compiler extension, which has a name and an apiVersion/);
    }
  });

  it('fails on an extension written for another API of the compiler, or one the registry rejects, naming the package', async () => {
    write({
      'api/package.json': { name: 'api', dependencies: { '@bad/api': '1' } },
      'api/node_modules/@bad/api/package.json': packageOf('@bad/api'),
      'api/node_modules/@bad/api/compiler.js': 'export default { name: \'@bad/api\', apiVersion: 99 };\n'
    });
    await expect(loadCompilerExtensions(`${root}/api`)).rejects.toThrow(`The compiler extension of @bad/api (dependency), ${root}/api/node_modules/@bad/api/compiler.js, is not valid: Extension "@bad/api" is written for the API 99 of the compiler`);

    write({ 'api/node_modules/@bad/api/compiler.js': 'export default { name: \'@bad/api\', apiVersion: 1, lexer: { blocks: [{ keyword: \'shout\' }] } };\n' });
    touch('api/node_modules/@bad/api/compiler.js');
    await expect(loadCompilerExtensions(`${root}/api`)).rejects.toThrow('@bad/api (dependency)');
  });

  it('fails when the extensions cannot be used together', async () => {
    const block = (name: string) => `export default { name: '${name}', apiVersion: 1, lexer: { blocks: [{ keyword: 'shout' }] }, typeCheck: { shout: () => [] }, clientGenerator: { shout: async () => ({ code: [] }) } };\n`;
    write({
      'both/package.json': { name: 'both', dependencies: { '@acme/a': '1', '@acme/b': '1' } },
      'both/node_modules/@acme/a/package.json': packageOf('@acme/a'),
      'both/node_modules/@acme/a/compiler.js': block('@acme/a'),
      'both/node_modules/@acme/b/package.json': packageOf('@acme/b'),
      'both/node_modules/@acme/b/compiler.js': block('@acme/b')
    });

    await expect(loadCompilerExtensions(`${root}/both`)).rejects.toThrow('The compiler extensions of the project cannot be used together: ');
  });

  it('does not keep a failure: it loads the modules again when called once they are fixed', async () => {
    write({ 'fix/package.json': { name: 'fix', dependencies: { '@acme/one': '1' } }, 'fix/node_modules/@acme/one/package.json': packageOf('@acme/one'), 'fix/node_modules/@acme/one/compiler.js': 'export default 3;\n' });
    await expect(loadCompilerExtensions(`${root}/fix`)).rejects.toThrow('is not valid');

    write({ 'fix/node_modules/@acme/one/compiler.js': extensionOf('fixed') });
    touch('fix/node_modules/@acme/one/compiler.js');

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
