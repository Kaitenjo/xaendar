import * as tools from '@xaendar/i18n/compiler';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { I18nMessage } from '@xaendar/i18n/compiler';
import type { LocatedMessage } from '../../types/located-message.type';
import { buildSourceCatalog, checkLocale, findKeyLine, readCatalog, serializeCatalog, toProjectPath } from './i18n-catalog.utils';

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'xaendar-catalog-'));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/**
 * A message of the project at a place.
 */
function located(id: string, text: string, file: string, line: number, extra: Partial<I18nMessage> = {}): LocatedMessage {
  return { message: { id, text, kind: 'text', explicitId: true, placeholders: [], span: { start: 0, end: 0 }, ...extra }, file, line };
}

describe('toProjectPath()', () => {
  it('writes the path relative to the project, with forward slashes', () => {
    expect(toProjectPath('/app', '/app/locale/messages.json')).toBe('locale/messages.json');
  });
});

describe('buildSourceCatalog()', () => {
  it('sorts the messages by id, the same one written in several places being one entry that lists them', () => {
    const catalog = buildSourceCatalog([
      located('b', 'B', 'src/x.html', 3, { description: 'The B' }),
      located('a', 'A', 'src/x.html', 1, { meaning: 'Letter' }),
      located('b', 'B', 'src/y.html', 5, { meaning: undefined }),
      located('b', 'B', 'src/x.html', 3),
      located('B', 'Capital', 'src/z.ts', 2),
      located('c', 'C', 'src/y.html', 1, { description: 'First' }),
      located('c', 'C', 'src/z.ts', 1, { description: 'Second' })
    ]);

    expect([...catalog.keys()]).toEqual(['B', 'a', 'b', 'c']);
    expect(catalog.get('b')).toEqual({ text: 'B', meaning: undefined, description: 'The B', placeholders: [], locations: ['src/x.html:3', 'src/y.html:5'] });
    expect(catalog.get('a')).toEqual({ text: 'A', meaning: 'Letter', description: undefined, placeholders: [], locations: ['src/x.html:1'] });
    expect(catalog.get('c')?.description).toBe('First');
  });

  it('takes the description of a later message when the first has none', () => {
    const catalog = buildSourceCatalog([located('a', 'A', 'x', 1), located('a', 'A', 'y', 2, { description: 'Late' })]);

    expect(catalog.get('a')?.description).toBe('Late');
  });
});

describe('serializeCatalog()', () => {
  it('writes the ids sorted, indented, with a line break at the end', () => {
    expect(serializeCatalog(new Map([['b', 'B "q"'], ['a', 'A\n']]))).toBe('{\n  "a": "A\\n",\n  "b": "B \\"q\\""\n}\n');
    expect(serializeCatalog(new Map())).toBe('{}\n');
  });

  it('keeps an id that is a name of Object.prototype as a key', () => {
    expect(serializeCatalog(new Map([['__proto__', 'x']]))).toBe('{\n  "__proto__": "x"\n}\n');
  });
});

describe('readCatalog()', () => {
  it('reads the translations of a file', () => {
    writeFileSync(`${dir}/it.json`, '{ "a": "A", "__proto__": "P" }');

    const { entries, text } = readCatalog(`${dir}/it.json`, dir);

    expect([...entries]).toEqual([['a', 'A'], ['__proto__', 'P']]);
    expect(text).toBe('{ "a": "A", "__proto__": "P" }');
  });

  it('reads a file that does not exist as an empty catalog', () => {
    expect(readCatalog(`${dir}/none.json`, dir)).toEqual({ entries: new Map(), text: '' });
  });

  it('fails, naming the file, for what is not a catalog', () => {
    writeFileSync(`${dir}/bad.json`, '{ "a": ');
    expect(() => readCatalog(`${dir}/bad.json`, dir)).toThrow(/^Cannot read bad\.json: /);
    for (const content of ['[]', 'null', '"a"', '1']) {
      writeFileSync(`${dir}/bad.json`, content);
      expect(() => readCatalog(`${dir}/bad.json`, dir)).toThrow('bad.json is not a catalog: expected a JSON object of the id of each message and its translation');
    }

    writeFileSync(`${dir}/bad.json`, '{ "a": 1 }');
    expect(() => readCatalog(`${dir}/bad.json`, dir)).toThrow('bad.json is not a catalog: the translation of "a" is not a string');
  });

  it('writes as escapes the control characters of a catalog it cannot read, which the terminal would run', () => {
    writeFileSync(`${dir}/bad.json`, JSON.stringify({ 'a\u001b[2J': 1 }));
    expect(() => readCatalog(`${dir}/bad.json`, dir)).toThrow('the translation of "a\\u001b[2J" is not a string');
    writeFileSync(`${dir}/bad.json`, '\u001b[2J');
    expect(() => readCatalog(`${dir}/bad.json`, dir)).toThrow('\\u001b');
  });
});

describe('findKeyLine()', () => {
  const text = '{\n  "x": "id",\n  "id" : "X",\n  "other"\n  :"Y"\n}';

  it('finds the line of a key, not the one of a value', () => {
    expect(findKeyLine(text, 'id')).toBe(3);
    expect(findKeyLine(text, 'other')).toBe(4);
    expect(findKeyLine(text, 'x')).toBe(2);
  });

  it('finds nothing for an id that is not a key', () => {
    expect(findKeyLine(text, 'Y')).toBeUndefined();
    expect(findKeyLine(text, 'none')).toBeUndefined();
    expect(findKeyLine('"a"', 'a')).toBeUndefined();
  });
});

describe('checkLocale()', () => {
  const source = new Map([
    ['hello', { text: 'Hello, {name}!', locations: [], placeholders: [] }],
    ['plain', { text: 'Plain', locations: [], placeholders: [] }],
    ['empty', { text: 'Empty', locations: [], placeholders: [] }],
    ['gone', { text: 'Gone', locations: [], placeholders: [] }]
  ]);
  const catalog = new Map([['hello', 'Ciao, {nome}!'], ['plain', 'Semplice'], ['empty', ''], ['old', 'Vecchio']]);
  const text = '{\n  "hello": "Ciao, {nome}!",\n  "old": "Vecchio"\n}';

  it('lists the translations that are missing, no longer used and not valid, with their lines, and counts them', () => {
    const report = checkLocale(source, new Set(), catalog, 'locale/it.json', text, 'warning', tools);

    expect(report).toEqual({
      translated: 1,
      inherited: 0,
      missing: 2,
      invalid: 1,
      unused: ['old'],
      problems: [
        { file: 'locale/it.json', line: 2, severity: 'error', message: expect.stringContaining('The translation of "hello" is not valid (unknown-placeholder') },
        { file: 'locale/it.json', line: 2, severity: 'error', message: expect.stringContaining('The translation of "hello" is not valid (missing-placeholder') },
        { file: 'locale/it.json', severity: 'warning', message: 'No translation of "empty": Empty' },
        { file: 'locale/it.json', severity: 'warning', message: 'No translation of "gone": Gone' },
        { file: 'locale/it.json', line: 3, severity: 'warning', message: '"old" is no longer a message of the project: remove it, or run xd extract-i18n --clean' }
      ]
    });
  });

  it('makes a missing translation an error, or no problem, as asked, always counting it', () => {
    const asError = checkLocale(source, new Set(), catalog, 'locale/it.json', text, 'error', tools);
    const ignored = checkLocale(source, new Set(), catalog, 'locale/it.json', text, 'ignore', tools);

    expect(asError.problems.filter(({ message }) => message.startsWith('No translation')).map(({ severity }) => severity)).toEqual(['error', 'error']);
    expect(ignored.problems.some(({ message }) => message.startsWith('No translation'))).toBe(false);
    expect(ignored.missing).toBe(2);
  });

  it('tells the column of a problem of syntax', () => {
    const report = checkLocale(new Map([['a', { text: 'A', locations: [], placeholders: [] }]]), new Set(), new Map([['a', 'B {']]), 'it.json', '', 'warning', tools);

    expect(report.problems[0].message).toMatch(/^The translation of "a" is not valid \(syntax, column \d+\): /);
  });
});
