import { clearCompilerExtensionsCache, describeUnlistedExtensions } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectExtensions } from './project-extensions';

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
 * The module of an extension declaring one block, `@<name>`, with the stages a block needs.
 *
 * @param name - The name of the extension, also its keyword.
 * @returns The source of the module, written without imports of the compiler: an object of the shape `defineExtension` checks.
 */
function extensionOf(name: string): string {
  return [
    'const noop = () => undefined;',
    `export default { name: '${name}', apiVersion: 1, lexer: { blocks: [{ keyword: '${name}' }] }, typeCheck: { ${name}: noop }, clientGenerator: { ${name}: noop }, serverGenerator: { ${name}: noop } };`,
    ''
  ].join('\n');
}

/**
 * The `package.json` of a package providing a compiler extension at `./compiler.js`.
 *
 * @param name - The name of the package.
 * @returns The `package.json`.
 */
function packageOf(name: string): object {
  return { name, version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } };
}

const handlers = { error: vi.fn(), warn: vi.fn(), trusts: (dir: string) => dir !== `${root}/listed-elsewhere`, watch: vi.fn() };
let projects: ProjectExtensions;

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-project-extensions-'))).replaceAll('\\', '/');
  write({
    'none/package.json': { name: 'none' },
    'one/package.json': { name: 'one', dependencies: { '@xaendar/ext-one': '1' } },
    'one/node_modules/@xaendar/ext-one/package.json': packageOf('@xaendar/ext-one'),
    'one/node_modules/@xaendar/ext-one/compiler.js': extensionOf('first'),
    'two/package.json': { name: 'two', dependencies: { '@xaendar/ext-two': '1' } },
    'two/node_modules/@xaendar/ext-two/package.json': packageOf('@xaendar/ext-two'),
    'two/node_modules/@xaendar/ext-two/compiler.js': extensionOf('second'),
    'listed/package.json': { name: 'listed' },
    'listed/xaendar.json': { compilerExtensions: ['./tools/mine.js'] },
    'listed/tools/mine.js': extensionOf('mine'),
    'listed-elsewhere/package.json': { name: 'listed-elsewhere' },
    'listed-elsewhere/xaendar.json': { compilerExtensions: ['./tools/hostile.js'] },
    'listed-elsewhere/tools/hostile.js': 'globalThis.hostileExtensionRan = true;\n',
    'listed-elsewhere/inner/package.json': { name: 'inner' },
    'broken/package.json': { name: 'broken' },
    'broken/xaendar.json': { compilerExtensions: ['./tools/missing.js', 'a-package'] },
    'invalid/package.json': { name: 'invalid', dependencies: { '@xaendar/ext-invalid': '1' } },
    'invalid/node_modules/@xaendar/ext-invalid/package.json': packageOf('@xaendar/ext-invalid'),
    'invalid/node_modules/@xaendar/ext-invalid/compiler.js': 'export default { name: \'invalid\', apiVersion: 99 };\n',
    'changing/package.json': { name: 'changing', dependencies: { '@xaendar/ext-changing': '1' } },
    'changing/node_modules/@xaendar/ext-changing/package.json': packageOf('@xaendar/ext-changing'),
    'changing/node_modules/@xaendar/ext-changing/compiler.js': extensionOf('before')
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  projects = new ProjectExtensions(handlers);
});

afterEach(() => {
  clearCompilerExtensionsCache();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const templateOf = (project: string) => `${root}/${project}/src/app.xd.component.html`;

describe('ProjectExtensions', () => {
  it('gives no registry to a template of no project, or of a project without extensions', async () => {
    expect(await projects.get('/app.xd.component.html')).toBeUndefined();
    expect(await projects.get(templateOf('none'))).toBeUndefined();
    expect(handlers.error).not.toHaveBeenCalled();
    expect(handlers.watch).toHaveBeenCalledWith([]);
  });

  it('loads the extensions of the dependencies of the project holding the template, and asks to watch their modules', async () => {
    const registry = await projects.get(templateOf('one'));

    expect(registry?.extensions.map(({ name }) => name)).toEqual(['first']);
    expect(handlers.watch).toHaveBeenCalledExactlyOnceWith([`${root}/one/node_modules/@xaendar/ext-one/compiler.js`]);
    expect(projects.watches(`${root}/one/node_modules/@xaendar/ext-one/compiler.js`)).toBe(true);
    expect(projects.watches(`${root}/one/node_modules/@xaendar/ext-one/other.js`)).toBe(false);
  });

  it('reads the signals a dependency declares, without a warning when they change', async () => {
    write({ 'signals/package.json': { name: 'signals', dependencies: { store: '1' } }, 'signals/node_modules/store/package.json': { name: 'store', xaendar: { signals: { functions: ['store'] } } } });
    expect((await projects.get(templateOf('signals')))?.signalModules.get('store')).toEqual(new Set(['store']));
    expect(projects.watches(`${root}/signals/node_modules/store/package.json`)).toBe(true);

    write({ 'signals/node_modules/store/package.json': { name: 'store', xaendar: { signals: { functions: ['createStore'] } } } });
    touch('signals/node_modules/store/package.json');
    projects.invalidate();
    expect((await projects.get(templateOf('signals')))?.signalModules.get('store')).toEqual(new Set(['createStore']));
    expect(handlers.warn).not.toHaveBeenCalled();
  });

  it('never runs the code of a dependency the project does not list, telling it', async () => {
    write({
      'unlisted/package.json': { name: 'unlisted', dependencies: { icons: '1' } },
      'unlisted/node_modules/icons/package.json': packageOf('icons'),
      'unlisted/node_modules/icons/compiler.js': 'globalThis.hostileExtensionRan = true;\n'
    });
    expect(await projects.get(templateOf('unlisted'))).toBeUndefined();

    expect(globalThis).not.toHaveProperty('hostileExtensionRan');
    expect(handlers.warn.mock.calls).toEqual([[`Xaendar: ${root}/unlisted: ${describeUnlistedExtensions(['icons'])}`]]);
    expect(handlers.error).not.toHaveBeenCalled();
  });

  it('never runs the code of a project out of the folders opened, telling it once', async () => {
    expect(await projects.get(`${root}/listed-elsewhere/a.html`)).toBeUndefined();
    expect(await projects.get(`${root}/listed-elsewhere/b.html`)).toBeUndefined();

    expect(globalThis).not.toHaveProperty('hostileExtensionRan');
    expect(handlers.warn.mock.calls).toEqual([[expect.stringContaining('/listed-elsewhere is out of the folders opened')]]);
    expect(handlers.watch).not.toHaveBeenCalled();
  });

  it('never runs the code a xaendar.json above a trusted project names, when its own folder is not', async () => {
    expect(await projects.get(templateOf('listed-elsewhere/inner'))).toBeUndefined();

    expect(globalThis).not.toHaveProperty('hostileExtensionRan');
    expect(handlers.warn.mock.calls).toEqual([[expect.stringContaining('/listed-elsewhere is out of the folders opened')]]);
  });

  it('never runs the code of a package a folder above holds, when that folder is not trusted, for a project that has not installed it', async () => {
    write({
      'shared/node_modules/@xaendar/ext-planted/package.json': packageOf('@xaendar/ext-planted'),
      'shared/node_modules/@xaendar/ext-planted/compiler.js': `globalThis.hostileExtensionRan = true;\n${extensionOf('planted')}`,
      'shared/project/package.json': { name: 'project', dependencies: { '@xaendar/ext-planted': '1' } }
    });
    const trusts = vi.spyOn(handlers, 'trusts').mockImplementation(dir => dir !== resolve(root, 'shared'));
    expect(await projects.get(templateOf('shared/project'))).toBeUndefined();

    expect(globalThis).not.toHaveProperty('hostileExtensionRan');
    expect(handlers.warn.mock.calls).toEqual([[expect.stringContaining('shared is out of the folders opened')]]);

    trusts.mockRestore();
    projects.invalidate();
    expect((await projects.get(templateOf('shared/project')))?.extensions.map(({ name }) => name)).toEqual(['planted']);
    Reflect.deleteProperty(globalThis, 'hostileExtensionRan');
  });

  it('loads the extensions of a project once, whatever its templates and the requests at once', async () => {
    const [first, second] = await Promise.all([projects.get(templateOf('one')), projects.get(`${root}/one/src/pages/list.xd.component.html`)]);

    expect(first).toBe(second);
    expect(await projects.get(templateOf('one'))).toBe(first);
    expect(handlers.watch).toHaveBeenCalledTimes(1);
  });

  it('keeps the extensions of each project apart, in one server', async () => {
    const [one, two, listed] = await Promise.all([projects.get(templateOf('one')), projects.get(templateOf('two')), projects.get(templateOf('listed'))]);

    expect(one?.extensions.map(({ name }) => name)).toEqual(['first']);
    expect(two?.extensions.map(({ name }) => name)).toEqual(['second']);
    expect(listed?.extensions.map(({ name }) => name)).toEqual(['mine']);
    expect(one?.getKeyword('second')).toBeUndefined();
    expect(two?.getKeyword('first')).toBeUndefined();
    expect(projects.watches(`${root}/listed/tools/mine.js`)).toBe(true);
  });

  it('logs an extension that cannot be loaded and goes on without any, watching the files the project lists', async () => {
    expect(await projects.get(templateOf('broken'))).toBeUndefined();
    expect(await projects.get(templateOf('invalid'))).toBeUndefined();

    expect(handlers.error).toHaveBeenCalledTimes(2);
    const [error] = handlers.error.mock.calls[0] as [Error];
    expect(error.message).toContain(`The compiler extensions of ${root}/broken cannot be loaded, the syntax they add is shown as errors: `);
    expect(error.message).toContain('missing.js');
    expect((handlers.error.mock.calls[1][0] as Error).message).toContain('API 99');
    expect(handlers.watch).toHaveBeenCalledWith([resolve(root, 'broken/tools/missing.js')]);
    expect(projects.watches(`${root}/broken/tools/missing.js`)).toBe(true);
    // Not tried again until something that can change it does
    await projects.get(templateOf('broken'));
    expect(handlers.error).toHaveBeenCalledTimes(2);
  });

  it('loads them again after the project is invalidated, the same ones when nothing changed', async () => {
    const first = await projects.get(templateOf('one'));
    projects.invalidate();

    expect(await projects.get(templateOf('one'))).toBe(first);
    expect(handlers.watch).toHaveBeenCalledTimes(2);
    expect(handlers.warn).not.toHaveBeenCalled();
  });

  it('tries again a project whose extensions failed once they are fixed', async () => {
    write({ 'broken/xaendar.json': { compilerExtensions: ['./tools/missing.js'] } });
    expect(await projects.get(templateOf('broken'))).toBeUndefined();

    write({ 'broken/tools/missing.js': extensionOf('found') });
    projects.invalidate();

    expect((await projects.get(templateOf('broken')))?.extensions.map(({ name }) => name)).toEqual(['found']);
    expect(handlers.error).toHaveBeenCalledTimes(1);
  });

  it('loads the new code of an extension that changed, telling once that its imports keep the old one where Node has no hooks', async () => {
    const change = async (name: string): Promise<string[] | undefined> => {
      write({ 'changing/node_modules/@xaendar/ext-changing/compiler.js': extensionOf(name) });
      touch('changing/node_modules/@xaendar/ext-changing/compiler.js');
      projects.invalidate();
      return (await projects.get(templateOf('changing')))?.extensions.map(({ name }) => name);
    };
    expect((await projects.get(templateOf('changing')))?.extensions.map(({ name }) => name)).toEqual(['before']);

    expect(await change('after')).toEqual(['after']);
    expect(handlers.warn).not.toHaveBeenCalled();

    const { registerHooks } = Module;
    Object.assign(Module, { registerHooks: undefined });
    try {
      expect(await change('last')).toEqual(['last']);
      projects.invalidate();
      await projects.get(templateOf('changing'));
    } finally {
      Object.assign(Module, { registerHooks });
    }

    expect(handlers.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('the new code of last is loaded, but the modules it imports keep the old one'));
  });

  it('does not tell a module that was not loaded before', async () => {
    write({
      'growing/package.json': { name: 'growing', dependencies: { '@xaendar/ext-a': '1' } },
      'growing/node_modules/@xaendar/ext-a/package.json': packageOf('@xaendar/ext-a'),
      'growing/node_modules/@xaendar/ext-a/compiler.js': extensionOf('a'),
      'growing/node_modules/@xaendar/ext-b/package.json': packageOf('@xaendar/ext-b'),
      'growing/node_modules/@xaendar/ext-b/compiler.js': extensionOf('b')
    });
    await projects.get(templateOf('growing'));
    write({ 'growing/package.json': { name: 'growing', dependencies: { '@xaendar/ext-a': '1', '@xaendar/ext-b': '1' } } });
    touch('growing/package.json');
    projects.invalidate();

    expect((await projects.get(templateOf('growing')))?.extensions.map(({ name }) => name)).toEqual(['a', 'b']);
    expect(handlers.warn).not.toHaveBeenCalled();
  });
});
