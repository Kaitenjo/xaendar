import { createRegistry, parseTemplate, transformTemplate } from '@xaendar/compiler';
import { ASTNodeType, type ASTNode, type ElementNode, type ExtensionNode } from '@xaendar/compiler/extension';
import { compileWith } from '@xaendar/compiler/testing';
import { compileServer } from '@xaendar/ssr-compiler';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';
import type { I18nCatalogOptions } from '../types/i18n-catalog-options.type';

const NAME = '@xaendar/i18n';
const signals = ['a', 'b', 'count', 'name', 'total', 'gender'];

/**
 * Compiles a template for the browser and the server with the options of the extension, if any.
 */
function build(template: string, options?: unknown) {
  return compileWith([i18nExtension], template, { signals, server: compileServer, extensionOptions: options === undefined ? undefined : { [NAME]: options } });
}

/**
 * Compiles a template with a catalog, checking it gave no problem.
 */
async function translated(template: string, catalog: Record<string, string>, locale = 'it') {
  const result = await build(template, { locale, catalog });
  expect(result.diagnostics).toEqual([]);
  return result;
}

/**
 * Checks that the template compiled with the catalog gives, for the browser and the server, the code the translated
 * template gives when it is written as it is.
 */
async function expectSame(template: string, catalog: Record<string, string>, written: string) {
  const result = await translated(template, catalog);
  const expected = await build(written);

  expect(expected.diagnostics).toEqual([]);
  expect(result.client).toBe(expected.client);
  expect(result.server).toBe(expected.server);
  // The template given nothing to translate is not the one that is translated
  expect(result.client).not.toBe((await build(template)).client);
}

/**
 * Gives the nodes a compilation with a catalog generates the code from.
 */
function transformed(template: string, options: I18nCatalogOptions): ASTNode[] {
  const extensions = createRegistry([i18nExtension]);
  return transformTemplate(template, parseTemplate(template, extensions), { extensions, extensionOptions: { [NAME]: options } });
}

describe('the transform of the i18n extension', () => {
  describe('the content of an element', () => {
    it('is the translated text', async () => {
      await expectSame('<h1 i18n="@@greeting">Hello</h1>', { greeting: 'Ciao' }, '<h1>Ciao</h1>');
    });

    it('has its interpolations where the translation moves them, any number of times', async () => {
      await expectSame('<p i18n="@@sum">{ a() } and { b() }</p>', { sum: '{b} e {a}, {b}' }, '<p>{ b() } e { a() }, { b() }</p>');
    });

    it('has its elements where the translation moves them, with their attributes and listeners and the translated text inside', async () => {
      const template = '<p i18n="@@links">Click <a href="/x" (click)="go()">here</a> or <b class="big">{ a() } <i>now</i></b>!</p>';
      const written = '<p><b class="big"><i>Ora</i>, { a() }</b> o <a href="/x" (click)="go()">qui</a>!</p>';

      await expectSame(template, { links: '<2><3>Ora</3>, {a}</2> o <1>qui</1>!' }, written);
    });

    it('has its empty elements where the translation moves them', async () => {
      await expectSame('<p i18n="@@lines">One<br />two</p>', { lines: 'Due<1/>uno' }, '<p>Due<br />uno</p>');
    });

    it('is tidied: the translation is written as the extractor writes, whitespace as a translator leaves it or not', async () => {
      await expectSame('<h1 i18n="@@greeting">Hello</h1>', { greeting: '\n  Ciao,\n   mondo  ' }, '<h1>Ciao, mondo</h1>');
    });

    it('keeps the characters the escapes write', async () => {
      const result = await translated('<h1 i18n="@@braces">Hello</h1>', { braces: 'Usa \\{graffe\\} e \\<tag> e \\\\ e #' });

      expect(result.client).toContain('text: \'Usa {graffe} e <tag> e \\\\ e #\'');
      expect(result.server).toContain('Usa {graffe} e &lt;tag&gt; e \\\\ e #');
    });
  });

  describe('an attribute', () => {
    it('has its static value translated, as the one written in the language of the catalog', async () => {
      await expectSame('<button i18n.title="@@close" title="Close" type="button">Go</button>', { close: 'Chiudi' }, '<button title="Chiudi" type="button">Go</button>');
    });

    it('is translated apart from the content of the element', async () => {
      await expectSame('<button i18n="@@go" i18n.title="@@close" title="Close">Go</button>', { go: 'Vai', close: '  Chiudi ' }, '<button title="Chiudi">Vai</button>');
    });
  });

  describe('a @plural', () => {
    const source = '@plural (count(), \'@@cart\') { @case (0) { None } @one { One item } @other { { count() } items, <b>{ total() }</b> } }';

    it('gets the branches of the translation, the categories of a language the source does not have, selecting with the locale of the build', async () => {
      const catalog = { cart: '{count, plural, =0 {Нет} one {{count} штука} few {{count} штуки, <1>{total}</1>} many {{count} штук, <1>{total}</1>} other {{count} штуки, <1>{total}</1>}}' };
      const written = '@plural (count()) { @case (0) { Нет } @one { { count() } штука } @few { { count() } штуки, <b>{ total() }</b> } @many { { count() } штук, <b>{ total() }</b> } @other { { count() } штуки, <b>{ total() }</b> } }';
      const result = await translated(source, catalog, 'ru');
      const expected = await build(written);

      expect(result.client).toContain('switch (_pluralCategory(__value, { locale: \'ru\' })) {');
      expect(result.server).toContain('switch (_pluralCategory(__value, { locale: \'ru\' })) {');
      expect(result.client).toBe(expected.client!.replace('_pluralCategory(__value)', '_pluralCategory(__value, { locale: \'ru\' })'));
      expect(result.server).toBe(expected.server!.replace('_pluralCategory(__value)', '_pluralCategory(__value, { locale: \'ru\' })'));
    });

    it('may drop branches of the source, and writes the selector where the source does not', async () => {
      const result = await translated(source, { cart: '{count, plural, one {Solo uno} other {{count}: <1>{total}</1>}}' }, 'it');
      const expected = await build('@plural (count()) { @one { Solo uno } @other { { count() }: <b>{ total() }</b> } }');

      expect(result.client).toBe(expected.client!.replace('_pluralCategory(__value)', '_pluralCategory(__value, { locale: \'it\' })'));
      expect(result.server).toBe(expected.server!.replace('_pluralCategory(__value)', '_pluralCategory(__value, { locale: \'it\' })'));
    });

    it('keeps the exact values of the source, whatever the form the translation writes them in', async () => {
      const result = await translated(source, { cart: '{count, plural, =0.0 {Vuoto} other {Altro <1>{total}</1> {count}}}' }, 'it');

      expect(result.client).toContain('if (__value === 0) {');
      expect(result.client).toContain('\'Vuoto\'');
    });

    it('names the locale of the build in a block with no translation, with or without a catalog, on both sides', async () => {
      const result = await build('<p>@plural (count()) { @one { One } @other { Many } }</p>', { locale: 'en' });
      const missing = await build('<p>@plural (count()) { @one { One } @other { Many } }</p>', { locale: 'en', catalog: {}, missing: 'ignore' });

      expect(result.diagnostics).toEqual([]);
      expect(result.client).toContain('_pluralCategory(__value, { locale: \'en\' })');
      expect(result.server).toContain('_pluralCategory(__value, { locale: \'en\' })');
      expect(missing.client).toBe(result.client);
    });

    it('is not drawn with the explicit locale without the options', async () => {
      const result = await build('<p>@plural (count()) { @one { One } @other { Many } }</p>');

      expect(result.client).toContain('_pluralCategory(__value)');
      expect(result.server).toContain('_pluralCategory(__value)');
    });
  });

  describe('a @select', () => {
    it('gets the keys of the translation', async () => {
      const source = '@select (gender(), \'@@who\') { @case (\'female\') { She } @case (\'male\') { He } @other { They } }';
      const result = await translated(source, { who: '{gender, select, female {Lei} other {Loro}}' }, 'it');
      const expected = await build('@select (gender()) { @case (\'female\') { Lei } @other { Loro } }');

      expect(result.client).toBe(expected.client);
      expect(result.server).toBe(expected.server);
    });

    it('writes no locale: it has no plural category to select', async () => {
      const result = await translated('@select (gender(), \'@@who\') { @other { They } }', { who: '{gender, select, other {Loro}}' }, 'it');

      expect(result.client).not.toContain('locale');
    });
  });

  describe('a message without a translation', () => {
    const template = '<h1 i18n="@@greeting">Hello</h1>';

    it('keeps its text and is reported as a warning with where it is, by default', async () => {
      const result = await build(template, { locale: 'it', catalog: { other: 'x' } });

      expect(result.client).toBe((await build(template)).client);
      expect(result.diagnostics).toEqual([{ message: 'No translation of the message "greeting" in the catalog of "it": its text stays the one of the template. Add "greeting": "Hello" to it, translated', span: { start: 4, end: 21 } }]);
    });

    it('is a warning when the translation is an empty text, as the tools leave a message not translated yet', async () => {
      const result = await build(template, { locale: 'it', catalog: { greeting: '' }, missing: 'warning' });

      expect(result.diagnostics).toHaveLength(1);
      expect(result.client).toBe((await build(template)).client);
    });

    it('is silent when the catalog says to ignore it', async () => {
      const result = await build(template, { locale: 'it', catalog: {}, missing: 'ignore' });

      expect(result.diagnostics).toEqual([]);
      expect(result.client).toBe((await build(template)).client);
    });

    it('fails the compilation when the catalog says so, naming the id, the text and where', async () => {
      const result = await build(template, { locale: 'it', catalog: {}, missing: 'error' });

      expect(result.client).toBeUndefined();
      // The browser and the server both fail
      expect(result.diagnostics).toHaveLength(2);
      expect(result.diagnostics[0]).toEqual({ message: expect.stringContaining('[Transform] No translation of the message "greeting" in the catalog of "it": Add "greeting": "Hello" to it, translated'), span: { start: 4, end: 21 } });
    });

    it('is not found among the properties every object has', async () => {
      const result = await build('<h1 i18n="@@toString">Hello</h1>', { locale: 'it', catalog: {}, missing: 'error' });

      expect(result.client).toBeUndefined();
    });

    it('is no concern of a build with no catalog: the source locale', async () => {
      const result = await build(template, { locale: 'en' });

      expect(result.diagnostics).toEqual([]);
      expect(result.client).toBe((await build(template)).client);
    });
  });

  describe('a translation that is not valid', () => {
    it('fails the compilation whatever `missing` says, listing every problem with the message and the translation', async () => {
      const result = await build('<p i18n="@@p">Hello, {a()}! <b>x</b></p>', { locale: 'it', catalog: { p: 'Ciao, {nome}! <1>' }, missing: 'ignore' });

      expect(result.client).toBeUndefined();
      expect(result.diagnostics[0].span).toEqual({ start: 3, end: 13 });
      expect(result.diagnostics[0].message).toContain('The translation of the message "p" in the catalog of "it" is not valid:\n- The translation is not valid at column 15');
      expect(result.diagnostics[0].message).toContain('The message is: Hello, {a}! <1>x</1>\nIts translation is: Ciao, {nome}! <1>');

      const several = await build('<p i18n="@@p">Hello, {a()}! <b>x</b></p>', { locale: 'it', catalog: { p: 'Ciao, {nome}!' } });
      expect(several.diagnostics[0].message).toContain('- {nome} is no placeholder of the source ({a}): a translation writes the ones the source does (column 7)\n- The translation does not write {a}, which the source does: write it where it belongs\n- The translation does not write <1>…</1>');
    });

    it('fails on a translation of another type than a text', async () => {
      const result = await build('<h1 i18n="@@greeting">Hello</h1>', { locale: 'it', catalog: { greeting: 4 } });

      expect(result.diagnostics[0]).toEqual({ message: expect.stringContaining('The translation of the message "greeting" is a text in the catalog of "it"'), span: { start: 4, end: 21 } });
    });

    it('fails on options it does not read', async () => {
      const result = await build('<h1>Hello</h1>', { language: 'it' });

      expect(result.diagnostics[0].message).toContain('@xaendar/i18n reads no option "language"');
    });
  });

  describe('the nodes', () => {
    it('carry the span of what they replace: the text the one of the content, a branch the one of its counterpart or of the other', () => {
      const template = '<p i18n="@@p">Hello <b>x</b></p>@plural (count(), \'@@c\') { @one { One } @other { Many } }';
      const nodes = transformed(template, { locale: 'ru', catalog: { p: '<1>x</1> Ciao', c: '{count, plural, one {Uno} few {Pochi} other {Molti}}' } });
      const paragraph = nodes[0] as ElementNode;
      const block = nodes[1] as ExtensionNode;

      expect(paragraph.children).toMatchObject([{ type: ASTNodeType.Element, tagName: 'b', span: { start: 20, end: 28 }, children: [{ value: 'x' }] }, { type: ASTNodeType.Text, value: ' Ciao', span: { start: 14, end: 28 } }]);
      expect(block.branches.map(({ kind, span }) => [kind, span])).toEqual([
        ['one', { start: template.indexOf('@one'), end: template.indexOf('@one') + '@one { One }'.length }],
        ['few', { start: template.indexOf('@other'), end: template.indexOf('@other') + '@other { Many }'.length }],
        ['other', { start: template.indexOf('@other'), end: template.indexOf('@other') + '@other { Many }'.length }]
      ]);
      expect(block.data.locale).toBe('ru');
    });

    it('are the compilation\'s own: the nodes the type-check and the editor read are left as the template writes them', async () => {
      const template = '<h1 i18n="@@cache">Hello</h1>';
      const extensions = createRegistry([i18nExtension]);
      const original = parseTemplate(template, extensions);
      const before = JSON.stringify(original, (_key, value) => (typeof value === 'object' && value !== null && 'kind' in value && typeof value.kind === 'number' ? undefined : value));
      const result = transformTemplate(template, original, { extensions, extensionOptions: { [NAME]: { locale: 'it', catalog: { cache: 'Ciao' } } } });

      expect(result).not.toBe(original);
      expect((result[0] as ElementNode).children).toMatchObject([{ value: 'Ciao' }]);
      expect(JSON.stringify(parseTemplate(template, extensions), (_key, value) => (typeof value === 'object' && value !== null && 'kind' in value && typeof value.kind === 'number' ? undefined : value))).toBe(before);
      expect((original[0] as ElementNode).children).toMatchObject([{ value: 'Hello' }]);
    });
  });

  describe('without the options', () => {
    it('give a type-check the template as written: it sees the interpolations where the template has them', async () => {
      const template = '<p i18n="@@a">{ a() } and { b() }</p><button i18n.title="@@b" title="Close">x</button>';
      const plain = await build(template);
      const withCatalog = await build(template, { locale: 'it', catalog: { a: '{b} e {a}', b: 'Chiudi' } });

      expect(withCatalog.client).not.toBe(plain.client);
      expect(withCatalog.typescript).toBe(plain.typescript);
      expect(withCatalog.typescript!.indexOf('root.a()')).toBeLessThan(withCatalog.typescript!.indexOf('root.b()'));
    });

    it('writes the same code whether or not the options are given, for a template with nothing to translate', async () => {
      const plain = await build('<h1>Hello</h1>@select (gender()) { @other { x } }');
      const withOptions = await build('<h1>Hello</h1>@select (gender()) { @other { x } }', { locale: 'it', catalog: { a: 'b' } });

      expect(withOptions.client).toBe(plain.client);
      expect(withOptions.server).toBe(plain.server);
    });
  });
});

describe('the transform of the i18n extension for a build holding every locale', () => {
  const RUNTIME = { mode: 'runtime', sourceLocale: 'en' };

  it('looks the marked attribute up in a binding of its own, on both sides, the others left as they are', async () => {
    const { client, server, diagnostics } = await build('<h1 i18n.title="@@hint" title="It\'s <new>" lang="en">Hi</h1>', RUNTIME);

    expect(diagnostics).toEqual([]);
    expect(client).toContain('import { _translate } from \'@xaendar/i18n\';');
    expect(client).toContain('return _translate(\'hint\', \'It\\\'s <new>\');');
    expect(client).toMatch(/name: 'title',\s+value: h1\$0\$title,\s+setter: _setReactiveProperty,\s+update: _setExpressionProperty/);
    expect(client).toContain('statics: [\'lang\', \'en\']');
    expect(server).toContain('import { _translate } from \'@xaendar/i18n\';');
    expect(server).toContain('_ssrAttribute(\'title\', _translate(\'hint\', \'It\\\'s <new>\'))');
  });

  it('compiles the content of an element, a @plural and a @select as without options', async () => {
    const template = '<h1 i18n="@@a">Hello, { name() }! <b>x</b></h1>@plural (count(), \'@@b\') { @one { One } @other { Many } }@select (gender(), \'@@c\') { @case (\'f\') { She } @other { They } }';
    const runtime = await build(template, RUNTIME);
    const plain = await build(template);

    expect(runtime.diagnostics).toEqual([]);
    expect(runtime.client).toBe(plain.client);
    expect(runtime.server).toBe(plain.server);
  });

  it('checks every message against every catalog, the ones that keep their text too', async () => {
    const template = '<h1 i18n="@@a" i18n.title="@@t" title="Hi">Hello, { name() }!</h1>';
    const catalogs = { it: { a: 'Ciao, {name}!', t: 'Ciao' }, fr: { a: 'Salut, {name}!' } };

    const { diagnostics } = await build(template, { ...RUNTIME, catalogs });
    expect(diagnostics.map(({ message }) => message)).toEqual([expect.stringContaining('No translation of the message "t" in the catalog of "fr": its text stays the one of the template')]);

    const failing = await build(template, { ...RUNTIME, catalogs, missing: 'error' });
    expect(failing.client).toBeUndefined();
    expect(failing.diagnostics[0].message).toContain('No translation of the message "t" in the catalog of "fr"');

    const invalid = await build(template, { ...RUNTIME, catalogs: { it: { a: 'Ciao, {nome}!', t: 'Ciao' } } });
    expect(invalid.client).toBeUndefined();
    expect(invalid.diagnostics[0].message).toContain('is not valid');
  });

  it('gives a component its input, and an input written by its attribute through it', () => {
    const [element] = transformed('<x-card i18n.label="@@l" label="Hi"></x-card>', { mode: 'runtime', sourceLocale: 'en' }) as [ElementNode];

    expect(element.attributes.find(({ name }) => name === 'label')!.value).toMatchObject({ type: ASTNodeType.Interpolation, replacesText: true });
  });
});
