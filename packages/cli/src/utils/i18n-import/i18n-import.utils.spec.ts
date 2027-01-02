import * as tools from '@xaendar/i18n/compiler';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { XaendarI18nConfig } from '../../types/xaendar-i18n-config.type';
import { resolveI18nConfig } from '../i18n-config/i18n-config.utils';
import { importI18n } from './i18n-import.utils';

/**
 * Temporary folder holding the fixture projects.
 */
let root: string;
let count = 0;
let log: MockInstance<typeof console.log>;
let warn: MockInstance<typeof console.warn>;
let error: MockInstance<typeof console.error>;

/**
 * The messages of the fixture projects.
 */
const SOURCE = { bye: 'Bye', hello: 'Hello, {name}!', items: '{n, plural, one {One} other {{n} items}}' };

/**
 * Creates a project holding the source catalog and the files given.
 */
function createProject(files: Record<string, string> = {}): string {
  const dir = `${root}/project-${count++}`;
  const all = { 'locale/messages.en.json': `${JSON.stringify(SOURCE, null, 2)}\n`, ...files };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(`${dir}/${path}`), { recursive: true });
    writeFileSync(`${dir}/${path}`, content);
  }

  return dir;
}

/**
 * Writes an XLIFF file of translations.
 */
function xliff(dir: string, name: string, targets: Record<string, string>, targetLocale = 'it', sources: Record<string, string> = SOURCE): string {
  writeFileSync(`${dir}/${name}`, tools.toXliff(Object.entries(targets).map(([id, target]) => ({ id, source: sources[id] ?? 'Other', target })), { sourceLocale: 'en', targetLocale }));
  return `${dir}/${name}`;
}

/**
 * Runs the import on a project.
 */
function run(dir: string, files: string[], options: Parameters<typeof importI18n>[2] = {}, i18n: Partial<XaendarI18nConfig> = {}): boolean {
  return importI18n(resolveI18nConfig({ sourceLocale: 'en', locales: { it: 'locale/messages.it.json', 'pt-BR': 'locale/pt.json' }, ...i18n }, dir), files, options, tools);
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-import-')));
});

beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('importI18n()', () => {
  it('merges the translations of a file into the catalog of its language, sorted, keeping the ones it has', () => {
    const dir = createProject({ 'locale/messages.it.json': JSON.stringify({ zeta: 'Zeta', bye: 'Vecchio' }) });
    const file = xliff(dir, 'it.xlf', { hello: 'Ciao, {name}!', bye: 'Ciao', items: '{n, plural, one {Uno} other {{n} elementi}}' });

    expect(run(dir, [file])).toBe(true);

    expect(JSON.parse(readFileSync(`${dir}/locale/messages.it.json`, 'utf-8'))).toEqual({ bye: 'Ciao', hello: 'Ciao, {name}!', items: '{n, plural, one {Uno} other {{n} elementi}}', zeta: 'Zeta' });
    expect(Object.keys(JSON.parse(readFileSync(`${dir}/locale/messages.it.json`, 'utf-8')))).toEqual(['bye', 'hello', 'items', 'zeta']);
    expect(log).toHaveBeenCalledWith('Imported 3 translations into locale/messages.it.json');
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('writes the first file of a language that has several', () => {
    const dir = createProject({ 'locale/pt.json': '{ "bye": "Tchau" }' });

    expect(run(dir, [xliff(dir, 'br.xlf', { bye: 'Falou' }, 'pt-BR')], {}, { locales: { 'pt-BR': ['locale/br.json', 'locale/pt.json'] } })).toBe(true);
    expect(JSON.parse(readFileSync(`${dir}/locale/br.json`, 'utf-8'))).toEqual({ bye: 'Falou' });
    expect(readFileSync(`${dir}/locale/pt.json`, 'utf-8')).toBe('{ "bye": "Tchau" }');
  });

  it('creates the catalog of a language that has none, in a folder that does not exist', () => {
    const dir = createProject();
    const file = xliff(dir, 'pt.xlf', { bye: 'Tchau' }, 'pt-br');

    expect(run(dir, [file])).toBe(true);

    expect(readFileSync(`${dir}/locale/pt.json`, 'utf-8')).toBe('{\n  "bye": "Tchau"\n}\n');
  });

  it('does not import an invalid translation, an id the project does not have, or a unit with no translation, and fails for the first', () => {
    const dir = createProject();
    writeFileSync(`${dir}/it.xlf`, tools.toXliff([
      { id: 'hello', source: 'Hello, {name}!', target: 'Ciao, {nome}!' },
      { id: 'gone', source: 'Gone', target: 'Via' },
      { id: 'bye', source: 'Bye' },
      { id: 'items', source: SOURCE.items, target: '{n, plural, one {Uno} other {{n} elementi}}' }
    ], { sourceLocale: 'en', targetLocale: 'it' }));

    expect(run(dir, [`${dir}/it.xlf`])).toBe(false);

    expect(JSON.parse(readFileSync(`${dir}/locale/messages.it.json`, 'utf-8'))).toEqual({ items: '{n, plural, one {Uno} other {{n} elementi}}' });
    expect(error.mock.calls.map(([line]) => line)).toEqual([
      expect.stringMatching(/^it\.xlf: error: The translation of "hello" is not valid \(unknown-placeholder\)/),
      expect.stringMatching(/^it\.xlf: error: The translation of "hello" is not valid \(missing-placeholder\)/)
    ]);
    expect(warn).toHaveBeenCalledWith('it.xlf: warning: "gone" is not a message of the project: skipped');
    expect(log).toHaveBeenCalledWith('Imported 1 translations into locale/messages.it.json');
  });

  it('warns when the source of a unit is not the message of the catalog any more, and imports it', () => {
    const dir = createProject();
    const file = xliff(dir, 'it.xlf', { bye: 'Ciao' }, 'it', { bye: 'Goodbye' });

    expect(run(dir, [file])).toBe(true);

    expect(warn).toHaveBeenCalledWith('it.xlf: warning: The source of "bye" is no longer "Goodbye" but "Bye": check the translation');
    expect(JSON.parse(readFileSync(`${dir}/locale/messages.it.json`, 'utf-8'))).toEqual({ bye: 'Ciao' });
  });

  it('writes nothing for a translation the catalog holds already, and merges several files of a language', () => {
    const dir = createProject({ 'locale/messages.it.json': JSON.stringify({ bye: 'Ciao' }) });
    const first = xliff(dir, 'a.xlf', { bye: 'Ciao' });
    const second = xliff(dir, 'b.xlf', { hello: 'Ciao, {name}!' });
    const before = readFileSync(`${dir}/locale/messages.it.json`, 'utf-8');

    expect(run(dir, [first])).toBe(true);
    expect(readFileSync(`${dir}/locale/messages.it.json`, 'utf-8')).toBe(before);
    expect(log).toHaveBeenLastCalledWith('Imported 1 translations');
    expect(run(dir, [first, second])).toBe(true);
    expect(JSON.parse(readFileSync(`${dir}/locale/messages.it.json`, 'utf-8'))).toEqual({ bye: 'Ciao', hello: 'Ciao, {name}!' });
  });

  it('takes the language from --locale in place of the trgLang', () => {
    const dir = createProject();
    const file = xliff(dir, 'x.xlf', { bye: 'Ciao' }, 'xx');

    expect(run(dir, [file], { locale: 'it' })).toBe(true);
    expect(run(dir, [file])).toBe(false);

    expect(error).toHaveBeenCalledWith('x.xlf: error: "xx" is not one of the languages of the project (it, pt-BR): add it to i18n.locales of xaendar.json, or give another language with --locale');
  });

  it('fails for a file with no valid trgLang, one that cannot be read and one that is not XLIFF 2.0, importing the others', () => {
    const dir = createProject();
    writeFileSync(`${dir}/none.xlf`, '<xliff version="2.0" srcLang="en"><file id="f"/></xliff>');
    writeFileSync(`${dir}/old.xlf`, '<xliff version="1.2"><file/></xliff>');
    const good = xliff(dir, 'good.xlf', { bye: 'Ciao' });

    expect(run(dir, [`${dir}/none.xlf`, `${dir}/old.xlf`, `${dir}/missing.xlf`, good], {}, { locales: { it: 'locale/messages.it.json' } })).toBe(false);

    const lines = error.mock.calls.map(([line]) => line as string);
    expect(lines[0]).toBe('none.xlf: error: The file has no valid trgLang to tell its language: give it with --locale, as --locale it');
    expect(lines[1]).toMatch(/^old\.xlf: error: Not an XLIFF 2.0 file/);
    expect(lines[2]).toMatch(/^missing\.xlf: error: ENOENT/);
    expect(JSON.parse(readFileSync(`${dir}/locale/messages.it.json`, 'utf-8'))).toEqual({ bye: 'Ciao' });
  });

  it('reports a unit that cannot be read, and imports the others of its file', () => {
    const dir = createProject();
    writeFileSync(`${dir}/it.xlf`, '<xliff version="2.0" srcLang="en" trgLang="it"><file id="f"><unit id="hello"><segment><source><ec/></source></segment></unit><unit id="bye"><segment><source>Bye</source><target>Ciao</target></segment></unit></file></xliff>');

    expect(run(dir, [`${dir}/it.xlf`])).toBe(false);

    expect(error.mock.calls.map(([line]) => line)).toEqual([expect.stringMatching(/^it\.xlf: error: An <ec> in the source of the unit "hello" ends no <sc>/)]);
    expect(JSON.parse(readFileSync(`${dir}/locale/messages.it.json`, 'utf-8'))).toEqual({ bye: 'Ciao' });
  });

  it('says none when the project translates into no language', () => {
    const dir = createProject();
    const file = xliff(dir, 'it.xlf', { bye: 'Ciao' });

    expect(run(dir, [file], {}, { locales: {} })).toBe(false);

    expect(error).toHaveBeenCalledWith(expect.stringContaining('(none)'));
    expect(existsSync(`${dir}/locale/messages.it.json`)).toBe(false);
  });

  it('fails when the source catalog holds no message, or the language given is not a tag', () => {
    const empty = createProject({ 'locale/messages.en.json': '{}' });
    const dir = createProject();
    const file = xliff(dir, 'it.xlf', { bye: 'Ciao' });

    expect(() => run(empty, [], {})).toThrow('locale/messages.en.json holds no message: run xd extract-i18n first');
    expect(() => run(dir, [file], { locale: 'it_IT' })).toThrow('"it_IT" is not a language tag: write it as "it" or "pt-BR".');
  });
});
