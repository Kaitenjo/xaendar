import { parseTemplate } from '@xaendar/compiler';
import { createRegistry } from '@xaendar/compiler/extension';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';
import { diagnoseI18n } from './diagnose-i18n.state';

const registry = createRegistry([i18nExtension]);
const root = mkdtempSync(join(tmpdir(), 'xd-diagnose-'));
let count = 0;

/**
 * Writes a project with the section and the catalogs given (`undefined` writes no file), and diagnoses a template of it.
 */
const diagnose = (template: string, section: Record<string, unknown> | undefined, catalogs: Record<string, Record<string, string> | string | undefined> = {}) => {
  const dir = join(root, String(count++));
  mkdirSync(join(dir, 'locale'), { recursive: true });
  writeFileSync(join(dir, 'xaendar.json'), JSON.stringify(section ? { i18n: section } : {}));
  for (const [file, content] of Object.entries(catalogs)) {
    if (content !== undefined) {
      writeFileSync(join(dir, 'locale', file), typeof content === 'string' ? content : JSON.stringify(content));
    }
  }

  const templatePath = join(dir, 'a.xd.component.html');
  return diagnoseI18n({ templatePath, source: template, ast: parseTemplate(template, registry), registry });
};

/**
 * Gives the span of the first text found in a template.
 */
const span = (template: string, text: string, from = 0) => ({ start: template.indexOf(text, from), end: template.indexOf(text, from) + text.length });

const SECTION = { sourceLocale: 'en', locales: { it: 'locale/it.json', de: 'locale/de.json' } };

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('diagnoseI18n', () => {
  it('finds nothing in a template with no message', () => {
    expect(diagnose('<h1>Hello</h1>', SECTION, { 'it.json': {} })).toEqual([]);
  });

  it('finds nothing in a template whose messages are translated in every language', () => {
    const template = '<h1 i18n="@@a">Hello, { name() }!</h1>';

    expect(diagnose(template, SECTION, { 'it.json': { a: 'Ciao, {name}!' }, 'de.json': { a: 'Hallo, {name}!' } })).toEqual([]);
  });

  it('warns of the message with no translation, naming every language that lacks it', () => {
    const template = '<h1 i18n="@@a">Hello</h1><p i18n="@@b">Bye</p>';
    const diagnostics = diagnose(template, SECTION, { 'it.json': { a: 'Ciao', b: 'Addio' }, 'de.json': {} });

    expect(diagnostics).toEqual([
      { span: span(template, 'i18n="@@a"'), severity: 'warning', message: 'No translation of "a" in de: Hello' },
      { span: span(template, 'i18n="@@b"'), severity: 'warning', message: 'No translation of "b" in de: Bye' }
    ]);
    expect(diagnose(template, SECTION, { 'it.json': {}, 'de.json': {} }).map(({ message }) => message)).toEqual(['No translation of "a" in it, de: Hello', 'No translation of "b" in it, de: Bye']);
  });

  it('counts an empty translation as missing', () => {
    expect(diagnose('<h1 i18n="@@a">Hello</h1>', SECTION, { 'it.json': { a: '' }, 'de.json': { a: 'Hallo' } }).map(({ message }) => message)).toEqual(['No translation of "a" in it: Hello']);
  });

  it('follows the missing option of the section', () => {
    const template = '<h1 i18n="@@a">Hello</h1>';

    expect(diagnose(template, { ...SECTION, missing: 'error' }, { 'it.json': {} }).map(({ severity }) => severity)).toEqual(['error']);
    expect(diagnose(template, { ...SECTION, missing: 'ignore' }, { 'it.json': {} })).toEqual([]);
  });

  it('leaves out the languages whose catalog cannot be read: a file that does not exist, is not JSON or is not a catalog', () => {
    const template = '<h1 i18n="@@a">Hello</h1>';

    expect(diagnose(template, SECTION, { 'it.json': undefined, 'de.json': '{' })).toEqual([]);
    expect(diagnose(template, SECTION, { 'it.json': '[]' })).toEqual([]);
  });

  it('reads every file of a language: a message another file translates is not missing, and its error is one', () => {
    const template = '<h1 i18n="@@a">Hello</h1>';
    const section = { ...SECTION, locales: { it: 'locale/it.json', 'it-CH': ['locale/ch.json', 'locale/it.json'] } };

    expect(diagnose(template, section, { 'it.json': { a: 'Ciao' }, 'ch.json': { a: '' } })).toEqual([]);
    expect(diagnose(template, section, { 'it.json': {}, 'ch.json': {} }).map(({ message }) => message)).toEqual(['No translation of "a" in it, it-CH: Hello']);
    expect(diagnose(template, section, { 'it.json': {} }).map(({ message }) => message)).toEqual(['No translation of "a" in it: Hello']);
    expect(diagnose(template, section, { 'it.json': { a: 'Ciao {name}' }, 'ch.json': {} })).toEqual([expect.objectContaining({ severity: 'error', message: expect.stringContaining('in it is not valid') })]);
  });

  it('says nothing about the translations without an i18n section, or with one that is not right', () => {
    const template = '<h1 i18n="@@a">Hello</h1>';

    expect(diagnose(template, undefined, { 'it.json': {} })).toEqual([]);
    expect(diagnose(template, { sourceLocale: 'not a tag' }, { 'it.json': {} })).toEqual([]);
  });

  it('reports the translation that is not valid with every problem and the language', () => {
    const template = '<h1 i18n="@@a">Hello, { name() }!</h1>';
    const diagnostics = diagnose(template, SECTION, { 'it.json': { a: 'Ciao, {nome}!' }, 'de.json': { a: 'Hallo, {name}!' } });

    expect(diagnostics.map(({ severity }) => severity)).toEqual(['error', 'error']);
    expect(diagnostics[0].message).toMatch(/^The translation of "a" in it is not valid \(unknown-placeholder, column 7\)/);
    expect(diagnostics[1].message).toMatch(/^The translation of "a" in it is not valid \(missing-placeholder\)/);
    expect(diagnostics[0].span).toEqual(span(template, 'i18n="@@a"'));
  });

  it('writes the column of a translation that cannot be read', () => {
    const [diagnostic] = diagnose('<h1 i18n="@@a">Hello</h1>', SECTION, { 'it.json': { a: 'Ciao {' } });

    expect(diagnostic.message).toMatch(/^The translation of "a" in it is not valid \(syntax, column \d+\)/);
  });

  it('checks the messages of the blocks and of the attributes as well', () => {
    const template = '<img i18n.alt="Photo@@p" alt="Photo" /><b i18n="@@x">Hi</b>@plural (n()) { @one { One } @other { { n() } more } }';
    const diagnostics = diagnose(template, { sourceLocale: 'en', locales: { it: 'locale/it.json' } }, { 'it.json': { p: 'Foto', x: 'Ciao' } });

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toMatch(/^No translation of "[0-9a-z]+" in it: \{n, plural, one \{One\} other \{\{n\} more\}\}$/);
  });

  it('errors on every msg an expression reads, whatever the project, and still checks the messages', () => {
    const template = '@import { msg } from \'@xaendar/i18n\'\n<h1 i18n="@@a" i18n.title="@@t" title="Hi">Hello</h1><p title="{ msg`One` }">{ msg`Two` }</p>';
    const error = { severity: 'error', message: expect.stringContaining('msg marks a message of the code') };
    const errors = [{ ...error, span: span(template, 'msg', template.indexOf('msg`One')) }, { ...error, span: span(template, 'msg', template.indexOf('msg`Two')) }];

    expect(diagnose(template, undefined)).toEqual(errors);
    expect(diagnose(template, SECTION, { 'it.json': { a: 'Ciao' } })).toEqual([...errors, { span: span(template, 'i18n.title="@@t"'), severity: 'warning', message: 'No translation of "t" in it: Hi' }]);
  });

  it('errors on the messages of the template that share an id with another text or meaning', () => {
    const template = '<h1 i18n="@@a">Hello</h1><p i18n="@@a">Hello</p><p i18n="@@a">Bye</p><p i18n="m|d@@a">Hello</p>';
    const diagnostics = diagnose(template, undefined);

    expect(diagnostics).toEqual([
      { span: span(template, 'i18n="@@a"', template.indexOf('Bye') - 12), severity: 'error', message: 'The id "a" is also the one of another message of this template, "Hello": two messages with another text or meaning need ids of their own, as xd extract-i18n requires' },
      { span: span(template, 'i18n="m|d@@a"'), severity: 'error', message: 'The id "a" is also the one of another message of this template, "Hello": two messages with another text or meaning need ids of their own, as xd extract-i18n requires' }
    ]);
  });

  it('warns of the message with an id of its own that the source catalog holds with another text', () => {
    const template = '<h1 i18n="@@a">Hello</h1><h2 i18n="@@b">Same</h2><h3 i18n>Digest</h3>';
    const diagnostics = diagnose(template, SECTION, { 'messages.en.json': { a: 'Older', b: 'Same', xyz: 'x' } });

    expect(diagnostics).toEqual([
      { span: span(template, 'i18n="@@a"'), severity: 'warning', message: 'The source catalog holds another text for the id "a": "Older". Another message of the project may use the id, or the catalog is out of date and so may be the translations: run xd extract-i18n' }
    ]);
  });
});
