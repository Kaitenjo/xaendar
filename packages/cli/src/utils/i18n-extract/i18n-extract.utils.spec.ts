import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import * as tools from '@xaendar/i18n/compiler';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { XaendarI18nConfig } from '../../types/xaendar-i18n-config.type';
import { resolveI18nConfig } from '../i18n-config/i18n-config.utils';
import { extractI18n, toXliffPath } from './i18n-extract.utils';

/**
 * Temporary folder holding the fixture projects.
 */
let root: string;

/**
 * The projects created so far, to give each test a folder of its own.
 */
let count = 0;

/**
 * The spies of the console, which the commands print through.
 */
let log: MockInstance<typeof console.log>;
let warn: MockInstance<typeof console.warn>;
let error: MockInstance<typeof console.error>;

/**
 * Creates a project with a component, its template and a module, and the package of the messages installed.
 *
 * @param files - More files, or files replacing the ones of the project, by path.
 * @returns The folder of the project.
 */
function createProject(files: Record<string, string> = {}): string {
  const dir = `${root}/project-${count++}`;
  const all: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'app', dependencies: { '@xaendar/i18n': '^1.0.0' } }),
    'tsconfig.json': JSON.stringify({ include: ['src/**/*.ts'] }),
    'node_modules/@xaendar/i18n/package.json': JSON.stringify({ name: '@xaendar/i18n', version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } }),
    'node_modules/@xaendar/i18n/compiler.js': 'export * from \'@xaendar/i18n/compiler\';\nexport { default } from \'@xaendar/i18n/compiler\';\n',
    'src/home.xd.component.ts': 'import { WebComponent } from \'@xaendar/core\';\n\n@WebComponent({ selector: \'app-home\', templateUrl: \'./home.xd.component.html\' })\nexport class Home {}\n',
    'src/home.xd.component.html': '<h1 i18n="Greeting|Shown first@@home.title">Hello, { user.name }!</h1>\n@plural (count) { @one { One item } @other { { count } items } }\n',
    'src/messages.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const bye = msg({ id: \'bye\' })`Bye`;\n',
    ...files
  };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(`${dir}/${path}`), { recursive: true });
    writeFileSync(`${dir}/${path}`, content);
  }

  return dir;
}

/**
 * Reads a file of a project.
 */
function read(dir: string, path: string): string {
  return readFileSync(`${dir}/${path}`, 'utf-8');
}

/**
 * Runs the extraction on a project, whose configuration is the one given.
 */
function run(dir: string, i18n: Partial<XaendarI18nConfig> = {}, options: Partial<Parameters<typeof extractI18n>[2]> = {}, project: Parameters<typeof extractI18n>[1] = {}): Promise<boolean> {
  return extractI18n(resolveI18nConfig({ sourceLocale: 'en', locales: { it: 'locale/messages.it.json' }, ...i18n }, dir), project, { format: 'json', check: false, clean: false, ...options }, tools);
}

/**
 * What the command printed, one line each: the problems, then the summary.
 */
function output(): string[] {
  return [...error.mock.calls, ...warn.mock.calls, ...log.mock.calls].map(([line]) => line as string);
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-extract-')));
});

beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  clearCompilerExtensionsCache();
  vi.restoreAllMocks();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('toXliffPath()', () => {
  it('names the XLIFF file after the catalog', () => {
    expect(toXliffPath('/app/locale/messages.it.json')).toBe('/app/locale/messages.it.xlf');
  });
});

describe('extractI18n()', () => {
  it('writes the catalog of the messages sorted by id, and reports each message with no translation as a warning', async () => {
    const dir = createProject();

    expect(await run(dir)).toBe(true);

    const [pluralId] = Object.keys(JSON.parse(read(dir, 'locale/messages.en.json'))).filter(id => id !== 'bye' && id !== 'home.title');
    expect(read(dir, 'locale/messages.en.json')).toBe(`${JSON.stringify({ bye: 'Bye', 'home.title': 'Hello, {user_name}!', [pluralId]: '{count, plural, one {One item} other {{count} items}}' }, null, 2)}\n`);
    expect(Object.keys(JSON.parse(read(dir, 'locale/messages.en.json')))).toEqual(['bye', 'home.title', pluralId].sort());
    expect(existsSync(`${dir}/locale/messages.it.json`)).toBe(false);
    expect(warn.mock.calls.map(([line]) => line)).toEqual([
      'locale/messages.it.json: warning: No translation of "bye": Bye',
      'locale/messages.it.json: warning: No translation of "home.title": Hello, {user_name}!',
      `locale/messages.it.json: warning: No translation of "${pluralId}": {count, plural, one {One item} other {{count} items}}`
    ]);
    expect(log.mock.calls.map(([line]) => line)).toEqual([
      '3 messages in 1 templates and 1 modules',
      'Wrote locale/messages.en.json',
      'it: 0 translated, 3 missing, 0 invalid, 0 unused'
    ]);
    expect(error).not.toHaveBeenCalled();
  });

  it('writes the catalog to the path the configuration gives, and leaves the file as it is when it holds the messages already', async () => {
    const dir = createProject();

    await run(dir, { source: 'i18n/source.json' });
    const written = read(dir, 'i18n/source.json');
    log.mockClear();
    await run(dir, { source: 'i18n/source.json' });

    expect(read(dir, 'i18n/source.json')).toBe(written);
    expect(log).toHaveBeenCalledWith('i18n/source.json is up to date');
  });

  it('checks the translations: the ones not valid are errors whatever `missing` says, the ones no longer used and the missing ones as asked', async () => {
    const dir = createProject({
      'locale/messages.it.json': JSON.stringify({ 'home.title': 'Ciao, {nome}!', old: 'Vecchio', bye: 'Ciao' }, null, 2)
    });

    expect(await run(dir, { missing: 'ignore' })).toBe(false);

    const lines = output();
    expect(lines.filter(line => line.startsWith('locale/messages.it.json:2: error: The translation of "home.title" is not valid'))).toHaveLength(2);
    expect(lines).toContain('locale/messages.it.json:3: warning: "old" is no longer a message of the project: remove it, or run xd extract-i18n --clean');
    expect(lines.some(line => line.includes('No translation'))).toBe(false);
    expect(lines).toContain('it: 1 translated, 1 missing, 1 invalid, 1 unused');
    expect(error).toHaveBeenLastCalledWith('✖  2 errors');
    expect(read(dir, 'locale/messages.it.json')).toBe(JSON.stringify({ 'home.title': 'Ciao, {nome}!', old: 'Vecchio', bye: 'Ciao' }, null, 2));
  });

  it('makes a missing translation an error with `missing: error`', async () => {
    const dir = createProject();

    expect(await run(dir, { missing: 'error' })).toBe(false);

    expect(error).toHaveBeenCalledWith('locale/messages.it.json: error: No translation of "bye": Bye');
    expect(error).toHaveBeenLastCalledWith('✖  3 errors');
  });

  it('removes the translations no longer used with --clean, sorting the file', async () => {
    const dir = createProject({ 'locale/messages.it.json': JSON.stringify({ old: 'Vecchio', bye: 'Ciao' }) });

    expect(await run(dir, {}, { clean: true })).toBe(true);

    expect(read(dir, 'locale/messages.it.json')).toBe('{\n  "bye": "Ciao"\n}\n');
    expect(log).toHaveBeenCalledWith('Wrote locale/messages.it.json');
  });

  it('leaves the translations of the messages of the libraries of the workspace, which the build of the project uses', async () => {
    const catalog = '{\n  "bye": "Ciao",\n  "ui.close": "Chiudi"\n}\n';
    const dir = createProject({
      'locale/messages.it.json': catalog,
      'libraries/ui/tsconfig.json': JSON.stringify({ include: ['src/**/*.ts'] }),
      'libraries/ui/src/messages.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const close = msg({ id: \'ui.close\' })`Close`;\n'
    });
    const project = { libs: { '@acme/ui': { root: 'libraries/ui' } } };

    expect(await run(dir, {}, {}, project)).toBe(true);
    expect(await run(dir, {}, { check: true, clean: true }, project)).toBe(true);
    expect(await run(dir, {}, { clean: true }, project)).toBe(true);

    expect(read(dir, 'locale/messages.it.json')).toBe(catalog);
    expect(read(dir, 'locale/messages.en.json')).not.toContain('ui.close');
    expect(output().filter(line => line.includes('ui.close'))).toEqual([]);
  });

  it('writes an XLIFF file for each language with --format xliff, the translation of a message its target', async () => {
    const dir = createProject({ 'locale/messages.it.json': JSON.stringify({ bye: 'Ciao', 'home.title': 'Ciao, {nome}!' }) });

    expect(await run(dir, { locales: { it: 'locale/messages.it.json', fr: 'locale/fr/messages.fr.json' } }, { format: 'xliff' })).toBe(false);

    const italian = tools.fromXliff(read(dir, 'locale/messages.it.xlf'));
    expect(italian.sourceLocale).toBe('en');
    expect(italian.targetLocale).toBe('it');
    expect(italian.units.map(({ id, source, target, meaning, description, locations }) => ({ id, source, target, meaning, description, locations }))).toEqual([
      { id: 'bye', source: 'Bye', target: 'Ciao', meaning: undefined, description: undefined, locations: ['src/messages.ts:2'] },
      { id: 'home.title', source: 'Hello, {user_name}!', target: undefined, meaning: 'Greeting', description: 'Shown first', locations: ['src/home.xd.component.html:1'] },
      expect.objectContaining({ source: '{count, plural, one {One item} other {{count} items}}', target: undefined })
    ]);
    expect(read(dir, 'locale/messages.it.xlf')).toContain('disp="{user.name}"');
    expect(read(dir, 'locale/messages.it.xlf')).toContain('<file id="f1" original="locale/messages.en.json">');
    expect(tools.fromXliff(read(dir, 'locale/fr/messages.fr.xlf')).targetLocale).toBe('fr');
    expect(existsSync(`${dir}/locale/fr/messages.fr.json`)).toBe(false);
  });

  it('takes the messages a language does not translate from its other files, checking each file once', async () => {
    const dir = createProject({
      'locale/mx.json': JSON.stringify({ bye: '', old: 'Viejo' }),
      'locale/ar.json': JSON.stringify({ bye: 'Chau' }),
      'locale/419.json': JSON.stringify({ bye: 'Adiós', 'home.title': 'Hola, {name}!', gone: 'Nada' })
    });
    const locales = { 'es-MX': ['locale/mx.json', 'locale/419.json'], 'es-AR': ['locale/ar.json', 'locale/419.json'] };

    expect(await run(dir, { locales }, { format: 'xliff', clean: true })).toBe(false);

    expect(error.mock.calls.map(([line]) => line as string).filter(line => line.startsWith('locale/'))).toEqual([
      expect.stringMatching(/^locale\/419\.json:1: error: The translation of "home\.title" is not valid/),
      expect.stringMatching(/^locale\/419\.json:1: error: The translation of "home\.title" is not valid/)
    ]);
    expect(warn.mock.calls.filter(([line]) => (line as string).includes('No translation'))).toHaveLength(2);
    expect(log.mock.calls.map(([line]) => line)).toEqual(expect.arrayContaining([
      'es-MX: 0 translated, 2 from other files, 1 missing, 0 invalid, 1 unused',
      'es-AR: 1 translated, 1 from other files, 1 missing, 0 invalid, 0 unused',
      'locale/419.json: 1 translated, 1 invalid, 1 unused',
      'Wrote locale/mx.json',
      'Wrote locale/419.json'
    ]));
    expect(JSON.parse(read(dir, 'locale/419.json'))).toEqual({ bye: 'Adiós', 'home.title': 'Hola, {name}!' });
    // The translators are not given the texts of the other files, which the import would copy into the one of the language
    expect(read(dir, 'locale/mx.xlf')).not.toContain('Adiós');
    expect(existsSync(`${dir}/locale/419.xlf`)).toBe(false);
  });

  it('checks a file that is the one of another language with that language only', async () => {
    const dir = createProject({ 'locale/pt.json': JSON.stringify({ bye: 'Tchau', gone: 'Nada' }) });

    expect(await run(dir, { locales: { pt: 'locale/pt.json', 'pt-BR': ['locale/br.json', 'locale/pt.json'] }, missing: 'ignore' })).toBe(true);

    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('"gone" is no longer a message'));
    expect(log.mock.calls.slice(-2).map(([line]) => line)).toEqual([
      'pt: 1 translated, 2 missing, 0 invalid, 1 unused',
      'pt-BR: 0 translated, 1 from other files, 2 missing, 0 invalid, 0 unused'
    ]);
  });

  it('writes nothing with --check, and fails when a file is not what the extraction writes', async () => {
    const dir = createProject({ 'locale/messages.en.json': '{}\n' });

    expect(await run(dir, {}, { check: true })).toBe(false);

    expect(read(dir, 'locale/messages.en.json')).toBe('{}\n');
    expect(error).toHaveBeenCalledWith('locale/messages.en.json: error: Out of date: run xd extract-i18n to update it');
    expect(log).toHaveBeenCalledWith('it: 0 translated, 3 missing, 0 invalid, 0 unused');
  });

  it('passes --check when the catalog, the cleaned catalogs and the XLIFF files are the ones the extraction writes', async () => {
    const dir = createProject({ 'locale/messages.it.json': JSON.stringify({ bye: 'Ciao' }) });
    await run(dir, {}, { format: 'xliff' });
    log.mockClear();

    expect(await run(dir, {}, { check: true, clean: true, format: 'xliff' })).toBe(true);

    expect(log).toHaveBeenCalledWith('locale/messages.en.json is up to date');
    expect(log).toHaveBeenCalledWith('locale/messages.it.xlf is up to date');
    expect(error).not.toHaveBeenCalled();
  });

  it('fails --check when an XLIFF file is missing or an unused translation would be removed by --clean', async () => {
    const dir = createProject({ 'locale/messages.it.json': JSON.stringify({ bye: 'Ciao', old: 'Vecchio' }) });
    await run(dir);

    expect(await run(dir, {}, { check: true, clean: true, format: 'xliff' })).toBe(false);

    expect(error).toHaveBeenCalledWith('locale/messages.it.json: error: Out of date: it holds 1 messages the project no longer has, which xd extract-i18n --clean removes');
    expect(error).toHaveBeenCalledWith('locale/messages.it.xlf: error: Out of date: run xd extract-i18n --format xliff to update it');
    expect(error).toHaveBeenLastCalledWith('✖  2 errors');
    expect(existsSync(`${dir}/locale/messages.it.xlf`)).toBe(false);
  });

  it('writes nothing, and reports every problem, when a template or a module cannot be read or an id is shared', async () => {
    const dir = createProject({
      'src/other.xd.component.ts': 'import { WebComponent } from \'@xaendar/core\';\n\n@WebComponent({ selector: \'app-other\', templateUrl: \'./other.xd.component.html\' })\nexport class Other {}\n',
      'src/other.xd.component.html': '<p i18n="@@home.title">Another text</p>',
      'src/broken.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const x = msg({ id: 1 })`x`;\n'
    });

    expect(await run(dir)).toBe(false);

    expect(output().filter(line => line.includes(': error: '))).toEqual([
      expect.stringMatching(/^src\/broken\.ts:2: error: /),
      expect.stringMatching(/^src\/home\.xd\.component\.html:1: error: The id "home\.title" is used by different messages: "Hello, \{user_name\}!"/)
    ]);
    expect(error).toHaveBeenLastCalledWith('✖  2 errors: nothing was written, since the catalog would miss messages');
    expect(existsSync(`${dir}/locale`)).toBe(false);
  });

  it('fails when the catalog of a language is not a catalog', async () => {
    const dir = createProject({ 'locale/messages.it.json': '[]' });

    await expect(run(dir)).rejects.toThrow('locale/messages.it.json is not a catalog');
  });

  it('reports an error in the singular', async () => {
    const dir = createProject({ 'locale/messages.it.json': JSON.stringify({ bye: 'Ciao {x}' }) });

    expect(await run(dir)).toBe(false);

    expect(error).toHaveBeenLastCalledWith('✖  1 error');
  });
});
