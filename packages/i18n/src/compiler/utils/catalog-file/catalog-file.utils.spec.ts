import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { findCatalogKey, readCatalogFile } from './catalog-file.utils';

const root = mkdtempSync(join(tmpdir(), 'xd-catalog-file-'));
let count = 0;

/**
 * Writes a file with the text given and reads it as a catalog.
 */
const write = (text: string) => {
  const path = join(root, `${count++}.json`);
  writeFileSync(path, text);
  return path;
};

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('readCatalogFile', () => {
  it('reads the id of each message and its text, with the text of the file', () => {
    const text = '{ "a": "Ciao", "b": "" }';
    const catalog = readCatalogFile(write(text));

    expect([...catalog!.entries]).toEqual([['a', 'Ciao'], ['b', '']]);
    expect(catalog!.text).toBe(text);
  });

  it.each([
    ['a file that does not exist', join(tmpdir(), 'xd-no-catalog-here.json')],
    ['a file that is not JSON', write('{')],
    ['a file that is an array', write('["a"]')],
    ['a file that is null', write('null')],
    ['a file holding a value that is no text', write('{ "a": 1 }')],
    ['a file larger than anyone writes', write(`{ "a": "b" }${' '.repeat(10 * 1024 * 1024)}`)],
    ['an empty file', write('')],
    ['a link to a device, which never ends', '/dev/zero']
  ])('gives nothing for %s', (_name, path) => {
    expect(readCatalogFile(path)).toBeUndefined();
  });

  it('reads the file again when its time or its size change, and never otherwise', () => {
    const path = write('{ "a": "one" }');
    const first = readCatalogFile(path);

    expect(readCatalogFile(path)).toBe(first);

    writeFileSync(path, '{ "a": "two" }');
    const later = new Date(Date.now() + 5_000);
    utimesSync(path, later, later);
    expect(readCatalogFile(path)?.entries.get('a')).toBe('two');

    writeFileSync(path, '{ "a": "three" }');
    utimesSync(path, later, later);
    expect(readCatalogFile(path)?.entries.get('a')).toBe('three');
  });

  it('forgets a file that goes away', () => {
    const path = write('{ "a": "x" }');
    readCatalogFile(path);
    rmSync(path);

    expect(readCatalogFile(path)).toBeUndefined();
  });
});

describe('findCatalogKey', () => {
  it('finds the span of the key of an id, quotes included', () => {
    const text = '{\n  "a.b": "x",\n  "c": "d"\n}\n';

    expect(findCatalogKey(text, 'c')).toEqual({ start: text.indexOf('"c"'), end: text.indexOf('"c"') + 3 });
    expect(findCatalogKey(text, 'a.b')).toEqual({ start: 4, end: 9 });
  });

  it('finds a key followed by spaces, tabs or line breaks before its colon', () => {
    const text = '{ "a" \t\r\n : "x" }';

    expect(findCatalogKey(text, 'a')).toEqual({ start: 2, end: 5 });
  });

  it('skips what is not a key: the same text as the value of another message', () => {
    const text = '{ "x": "a", "a": "b" }';

    expect(findCatalogKey(text, 'a')).toEqual({ start: text.lastIndexOf('"a"'), end: text.lastIndexOf('"a"') + 3 });
  });

  it('finds none for an id the text does not hold', () => {
    expect(findCatalogKey('{ "a": "x" }', 'b')).toBeUndefined();
    expect(findCatalogKey('{ "x": "a" }', 'a')).toBeUndefined();
  });
});
