import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { PluginContext, RolldownOutput } from 'rolldown';
import { build as buildWithVite } from 'vite';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import type { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { createConfigHook } from '../config/config';
import { createLoadHook } from '../load/load';
import { createTemplateModuleSpecifier } from '../plugin-utils/plugin.utils';
import { createSourceTransformHook } from '../source-transform/source-transform';
import { xaendarPlugin } from './plugin';

/**
 * Temporary directory holding the fixture projects.
 */
let root: string;

/**
 * A template with the markers of the messages, and the same one without them.
 */
const MARKED = '<h1 i18n="Greeting@@home.greeting">Hello, { 1 + 1 }!</h1><button i18n.title="Close it" title="Close" type="button">Go <b>on</b></button>';
const PLAIN = '<h1>Hello, { 1 + 1 }!</h1><button title="Close" type="button">Go <b>on</b></button>';

/**
 * A template with a `@plural` and a `@select`.
 */
const BLOCKS = '@plural (2, \'cart items@@cart\') { @case (0) { Empty } @one { One } @other { { 2 } items, <b>many</b> } }@select (\'a\') { @case (\'a\') { A } @other { B } }';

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

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-plugin-i18n-'))));
  write({
    // A project depending on the package: installing it is enough, its package.json declares the module of its extension
    'app/package.json': { name: 'app', dependencies: { '@xaendar/i18n': '^1.0.0' } },
    'app/src/foo.xd.component.html': MARKED,
    // The module is the real extension, built from the sources of the repository here
    'app/node_modules/@xaendar/i18n/package.json': { name: '@xaendar/i18n', xaendar: { compilerExtension: './compiler.js' } },
    'app/node_modules/@xaendar/i18n/compiler.js': 'export { default } from \'@xaendar/i18n/compiler\';\n',
    // The same template in a project that does not depend on it
    'without/package.json': { name: 'without' },
    'without/src/foo.xd.component.html': MARKED,
    'plain/package.json': { name: 'plain' },
    'plain/src/foo.xd.component.html': PLAIN
  });
});

afterEach(() => {
  clearCompilerExtensionsCache();
  vi.restoreAllMocks();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * Builds the state of the plugin of a project.
 *
 * @param project - The folder of the project, which the commands run from.
 * @param template - The template of its component.
 * @returns The state.
 */
function createState(project: string, template: string, extensionOptions?: XaendarPluginState['extensionOptions']): XaendarPluginState {
  vi.spyOn(process, 'cwd').mockReturnValue(`${root}/${project}`);
  const read = (path: string) => (path === `${root}/${project}/src/foo.xd.component.html` ? template : undefined);
  return {
    host: { fileExists: (path: string) => read(path) !== undefined, readFile: read } as unknown as NodeCompilerHost,
    compilerOptions: {},
    projectFileNames: [],
    customElements: [],
    strictEvents: true,
    security: {},
    styles: [],
    minifyStyles: false,
    isBuild: false,
    moduleFiles: new Set([`${root}/${project}/src/foo.xd.component.html`]),
    root: `${root}/${project}`,
    staticReport: false,
    logInfo: vi.fn(),
    setLogger: vi.fn(),
    logError: vi.fn(),
    strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY },
    compilerExtensionNames: [],
    extensionOptions
  };
}

/**
 * Runs the `config` hook of Vite, which loads the extensions, then loads the template as the plugin does.
 *
 * @param project - The folder of the project.
 * @param template - The template of its component.
 * @param consumer - The environment: the browser or the server.
 * @param i18n - The `i18n` option of the plugin, if any.
 * @returns The code of the module of the template, the state, and the warnings the hook gave Vite.
 */
async function build(project: string, template: string, consumer: 'client' | 'server', i18n?: Record<string, unknown>): Promise<{ code: string, state: XaendarPluginState, warn: ReturnType<typeof vi.fn> }> {
  const state = createState(project, template, i18n && { '@xaendar/i18n': i18n });
  await (createConfigHook(state) as unknown as (config: object, env: { mode: string }) => Promise<unknown>)({}, { mode: 'development' });
  const warn = vi.fn();
  const ctx = { addWatchFile: vi.fn(), error: (message: string) => { throw new Error(message); }, warn, environment: { name: consumer === 'client' ? 'client' : 'ssr', config: { consumer } } } as unknown as PluginContext;
  const id = `\0${createTemplateModuleSpecifier(`${root}/${project}/src/foo.xd.component.html`, [])}`;
  const result = await createLoadHook(state).call(ctx, id, { rawId: id, attributes: {} }) as { code: string };
  return { code: result.code, state, warn };
}

describe('the i18n extension of a project depending on @xaendar/i18n', () => {
  it.each(['client', 'server'] as const)('compiles the markers for the %s as the template without them', async consumer => {
    const { code, state } = await build('app', MARKED, consumer);
    const expected = await build('plain', PLAIN, consumer);

    expect(state.extensions?.sources.map(({ extension, package: name }) => [extension, name])).toEqual([['@xaendar/i18n', '@xaendar/i18n']]);
    expect(code).toBe(expected.code);
    expect(code).not.toContain('i18n');
  });

  it.each(['client', 'server'] as const)('compiles a @plural and a @select for the %s, importing the helper of the package the module of the template reads', async consumer => {
    const { code } = await build('app', BLOCKS, consumer);

    expect(code).toContain('import { pluralCategory as _pluralCategory } from \'@xaendar/i18n\';');
    expect(code).toContain('function plural0$selector(context)');
    expect(code).toContain('function select1$selector(context)');
    expect(code).toContain(consumer === 'client' ? '_switch(' : 'plural0$selector.call(this, context)');
    expect(code).toContain('items, ');
  });

  it('imports nothing of the package for a template with a @select only', async () => {
    const { code } = await build('app', '@select (\'a\') { @other { B } }', 'client');

    expect(code).not.toContain('@xaendar/i18n');
  });

  it('fails the build of a @plural the extension rejects, naming what is missing', async () => {
    await expect(build('app', '@plural (2) { @one { One } }', 'client')).rejects.toThrow('A @plural needs its @other');
  });

  it('fails the build of a template with a marker the extension rejects, naming the marker', async () => {
    await expect(build('app', '<p i18n.title>Hello</p>', 'client')).rejects.toThrow('i18n.title marks the attribute title, which <p> does not write');
  });

  it('writes the same attributes as any other without the package, a marker the extension rejects included', async () => {
    const { code } = await build('without', MARKED, 'client');

    expect(code).toContain("'i18n', 'Greeting@@home.greeting'");
    expect(code).toContain("'i18n.title', 'Close it'");
    await expect(build('without', '<p i18n.title>Hello</p>', 'client')).resolves.toBeDefined();
  });

  it('does not know @plural and @select without the package, as any other keyword', async () => {
    await expect(build('without', BLOCKS, 'client')).rejects.toThrow('Unknown flow-control keyword');
    await expect(build('without', BLOCKS, 'server')).rejects.toThrow('Unknown flow-control keyword');
  });
});

describe('the i18n option of the plugin', () => {
  const TRANSLATED = '<h1 i18n="@@greeting">Hello, { 1 + 1 }!</h1><button i18n.title="@@close" title="Close" type="button">Go <b>on</b></button>';
  const catalog = { greeting: 'Ciao, {INTERPOLATION}!', close: 'Chiudi' };

  it.each(['client', 'server'] as const)('compiles the templates for the %s as the catalog translates them, the code of the template written in that language', async consumer => {
    const { code, warn } = await build('app', TRANSLATED, consumer, { locale: 'it', catalog });
    const expected = await build('plain', '<h1>Ciao, { 1 + 1 }!</h1><button title="Chiudi" type="button">Go <b>on</b></button>', consumer);

    expect(code).toBe(expected.code);
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives the plural blocks the locale of the build', async () => {
    const { code } = await build('app', BLOCKS, 'client', { locale: 'ru', catalog: { cart: '{INTERPOLATION, plural, one {Uno} few {Pochi} other {{INTERPOLATION} <1>molti</1>}}' } });

    expect(code).toContain('_pluralCategory(__value, { locale: \'ru\' })');
    expect(code).toContain('Pochi');
  });

  it('warns once about a message without a translation, from the environment of the browser, with the template and where the message is', async () => {
    const client = await build('app', TRANSLATED, 'client', { locale: 'it', catalog: { close: 'Chiudi' } });
    const server = await build('app', TRANSLATED, 'server', { locale: 'it', catalog: { close: 'Chiudi' } });

    expect(client.warn).toHaveBeenCalledTimes(1);
    expect(client.warn.mock.calls[0][0]).toContain(`${root}/app/src/foo.xd.component.html\n[Ln 1, Col 5] - No translation of the message "greeting" in the catalog of "it"`);
    expect(client.warn.mock.calls[0][0]).toContain(' ---> i18n="@@greeting"');
    expect(server.warn).not.toHaveBeenCalled();
    // The text of the template stays
    expect(client.code).toContain('Hello, ');
  });

  it('fails the build of a message without a translation when it says so, and of a translation that is not valid', async () => {
    await expect(build('app', TRANSLATED, 'client', { locale: 'it', catalog: {}, missing: 'error' })).rejects.toThrow('No translation of the message "greeting"');
    await expect(build('app', TRANSLATED, 'server', { locale: 'it', catalog: { greeting: 'Ciao', close: 'x' }, missing: 'ignore' })).rejects.toThrow('The translation of the message "greeting" in the catalog of "it" is not valid');
  });

  it('is ignored silently by a template of the project, but a project not depending on @xaendar/i18n fails when it sets the option', async () => {
    await expect(build('without', PLAIN, 'client', { locale: 'it', catalog })).rejects.toThrow('The i18n option of the plugin needs the package @xaendar/i18n');
  });

  it('writes the template as it is when no option is given, and as the source locale when no catalog is', async () => {
    const { code } = await build('app', TRANSLATED, 'client');
    const withLocale = await build('app', TRANSLATED, 'client', { locale: 'en' });

    expect(withLocale.code).toBe(code);
    expect(withLocale.warn).not.toHaveBeenCalled();
  });
});

describe('the i18n option of the plugin for the messages in code', () => {
  const MODULE = "import { msg } from '@xaendar/i18n';\nexport const title = msg({ id: 'title' })`Hello, ${name}!`;\nexport const close = msg({ id: 'close' })`Close`;\n";
  const catalog = { title: 'Ciao, {name}!' };

  /**
   * Runs the `config` hook, then the transform of the compiler extensions on a module of the project, in a build.
   *
   * @param project - The folder of the project.
   * @param code - The code of the module.
   * @param consumer - The environment: the browser or the server.
   * @param i18n - The `i18n` option of the plugin, if any.
   * @returns What the hook returned, and the warnings it gave Vite.
   */
  async function transform(project: string, code: string, consumer: 'client' | 'server', i18n?: Record<string, unknown>): Promise<{ result: unknown, warn: ReturnType<typeof vi.fn> }> {
    const state = createState(project, PLAIN, i18n && { '@xaendar/i18n': i18n });
    state.isBuild = true;
    await (createConfigHook(state) as unknown as (config: object, env: { mode: string }) => Promise<unknown>)({}, { mode: 'production' });
    const warn = vi.fn();
    const ctx = { warn, error: (message: string) => { throw new Error(message); }, environment: { name: consumer === 'client' ? 'client' : 'ssr', config: { consumer } } } as unknown as PluginContext;
    const path = `${root}/${project}/src/util.ts`;
    const result = await createSourceTransformHook(state).call(ctx as never, code, path, { moduleType: 'ts', rawId: path, attributes: {}, ssr: consumer === 'server' });
    return { result, warn };
  }

  it.each(['client', 'server'] as const)('translates the messages of a module for the %s, with a map to the module', async consumer => {
    const { result } = await transform('app', MODULE, consumer, { locale: 'it', catalog: { ...catalog, close: 'Chiudi' } });
    const { code, map } = result as { code: string, map: { sources: string[], mappings: string } };

    expect(code).toContain('export const title = `Ciao, ${(name) ?? \'\'}!`;');
    expect(code).toContain('export const close = `Chiudi`;');
    expect(map.sources).toEqual([`${root}/app/src/util.ts`]);
    expect(map.mappings).not.toBe('');
  });

  it('leaves a module as it is without the i18n option, and in a project not depending on the package', async () => {
    for (const result of [(await transform('app', MODULE, 'client')).result, (await transform('plain', MODULE, 'client')).result]) {
      expect(result).toBeUndefined();
    }
  });

  it('warns about a message without a translation, naming the module and the line of the message, and keeps it', async () => {
    const { result, warn } = await transform('app', MODULE, 'client', { locale: 'it', catalog });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(`${root}/app/src/util.ts\n[Ln 3, Col 22] - No translation of the message`);
    expect((result as { code: string }).code).toContain("export const close = msg({ id: 'close' })`Close`;");
  });

  it('fails the build of a module with a msg the extension rejects, naming the module and the line', async () => {
    await expect(transform('app', "import { msg } from '@xaendar/i18n';\nexport const x = msg('Hello');\n", 'client', { locale: 'it', catalog })).rejects.toThrow(`${root}/app/src/util.ts\n[Ln 2, Col 18]`);
  });

  it('fails the build of a message without a translation when it says so', async () => {
    await expect(transform('app', MODULE, 'client', { locale: 'it', catalog: {}, missing: 'error' })).rejects.toThrow('No translation of the message "title"');
  });

  it('reads the module before Vite writes the value of the member of an enum in its place, which would name another placeholder', async () => {
    const source = "import { msg } from '@xaendar/i18n';\nenum Status { Open = 'open' }\nexport const label = (count: number) => msg({ id: 'status' })`Status: ${Status.Open}, ${count as number}`;\n";
    write({
      'enum/package.json': { name: 'enum', type: 'module', dependencies: { '@xaendar/i18n': '^1.0.0' } },
      'enum/node_modules/@xaendar/i18n/package.json': { name: '@xaendar/i18n', xaendar: { compilerExtension: './compiler.js' } },
      'enum/node_modules/@xaendar/i18n/compiler.js': 'export { default } from \'@xaendar/i18n/compiler\';\n',
      'enum/tsconfig.json': { compilerOptions: { strict: true, noEmit: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', types: [], skipLibCheck: true, paths: { '@xaendar/i18n': ['./stubs/i18n.ts'] } }, include: ['src'] },
      'enum/stubs/i18n.ts': 'export declare function msg(options: { id: string }): (texts: TemplateStringsArray, ...values: unknown[]) => string;\n',
      'enum/src/main.ts': source
    });
    vi.spyOn(process, 'cwd').mockReturnValue(`${root}/enum`);

    const [{ output: [{ code, map }] }] = await buildWithVite({
      root: `${root}/enum`,
      configFile: false,
      logLevel: 'silent',
      plugins: [xaendarPlugin({ i18n: { locale: 'it', catalog: { status: '{count}: stato {Status_Open}' }, missing: 'error' } })],
      build: { write: false, minify: false, sourcemap: true, lib: { entry: `${root}/enum/src/main.ts`, formats: ['es'] }, rolldownOptions: { external: [/^@xaendar\//] } }
    }) as RolldownOutput[];

    expect(code).toMatch(/\$\{_1 \?\? (?:''|\"\")\}: stato \$\{_0 \?\? (?:''|\"\")\}`\)\("open", count\)/);
    // The map goes back to the source, through the plugins leaving the module as it is
    expect(map!.sourcesContent).toEqual([source]);
  });
});

describe('the i18n option of the plugin for a build holding every locale', () => {
  const TEMPLATE = '<h1 i18n="@@greeting" i18n.title="@@hint" title="Welcome">Hello</h1>';
  const RUNTIME = { mode: 'runtime', sourceLocale: 'en' };

  it.each(['client', 'server'] as const)('gives the extension its options: the template looks its texts up on the %s, with no locale of the build', async consumer => {
    const { code, warn } = await build('app', TEMPLATE, consumer, { ...RUNTIME, catalogs: { it: { greeting: 'Ciao', hint: 'Benvenuto' } } });

    expect(code).toContain('import { _translate } from \'@xaendar/i18n\';');
    expect(code).toContain('_translate(\'hint\', \'Welcome\')');
    expect(code).toContain('Hello');
    expect(code).not.toContain('Benvenuto');
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once about each locale missing a translation', async () => {
    const options = { ...RUNTIME, catalogs: { it: { greeting: 'Ciao' }, fr: { greeting: 'Salut', hint: 'Bienvenue' } } };
    const client = await build('app', TEMPLATE, 'client', options);
    const server = await build('app', TEMPLATE, 'server', options);

    expect(client.warn).toHaveBeenCalledTimes(1);
    expect(client.warn.mock.calls[0][0]).toContain('No translation of the message "hint" in the catalog of "it"');
    expect(server.warn).not.toHaveBeenCalled();
  });
});
