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

describe('the messages shown before their translations', () => {
  const template = '<label i18n="@@name">Name <input i18n.placeholder placeholder="Ann" /></label><a i18n.href="@@terms" href="/terms" i18n.title title="{ `Of ${ name() }` }">{ name() }</a>@plural (count(), \'items\') { @one { One item } @other { { count() } items } }';

  it('are the ones of the template, whatever the catalog, with no warning', async () => {
    const pseudo = await build(template, { locale: 'en', catalog: { name: '{' }, missing: 'error', pseudo: true });

    expect(pseudo.diagnostics).toEqual([]);
    for (const text of ['[Ñàmé ', '[Àññ~]', '[Öf ', '/terms', '[Öñé îtém~~~]', ' îtémš~~]']) {
      expect(pseudo.client).toContain(text);
      expect(pseudo.server).toContain(text);
    }
  });

  it('are written in the code of a build holding every locale too, with no lookup', async () => {
    const runtime = await build(template, { mode: 'runtime', sourceLocale: 'en', catalogs: { it: {} }, missing: 'error', pseudo: true });
    const single = await build(template, { locale: 'en', pseudo: true });

    expect(runtime.diagnostics).toEqual([]);
    expect(runtime.client).toBe(single.client);
    expect(runtime.server).toBe(single.server);
  });
});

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

    it('is the text the catalog writes, its whitespace included', async () => {
      await expectSame('<h1 i18n="@@greeting">Hello</h1>', { greeting: '\n  Ciao,\n   mondo  ' }, '<h1>\n  Ciao,\n   mondo  </h1>');
      await expectSame('<pre i18n="@@receipt">\nCoffee      2.50\nCroissant   1.80\n</pre>', { receipt: 'Caffè       2,50\nCornetto    1,80' }, '<pre>Caffè       2,50\nCornetto    1,80</pre>');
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
      await expectSame('<button i18n="@@go" i18n.title="@@close" title="Close">Go</button>', { go: 'Vai', close: '  Chiudi ' }, '<button title="  Chiudi ">Vai</button>');
    });

    it('may hold the URL of a page of the language, or of the origin the message loads a resource from', async () => {
      await expectSame('<a i18n.href="@@u" href="/en">x</a>', { u: 'https://it.example/' }, '<a href="https://it.example/">x</a>');
      await expectSame('<iframe i18n.src="@@u" src="https://video.example/en"></iframe>', { u: 'https://video.example/it' }, '<iframe src="https://video.example/it"></iframe>');
      await expectSame('<iframe i18n.src="@@u" src="//video.example/en"></iframe>', { u: '/it.html' }, '<iframe src="/it.html"></iframe>');
    });

    it.each([
      ['<a i18n.href="@@u" href="/en">x</a>', ' JavaScript:alert(1)'],
      ['<img i18n.srcset="@@u" srcset="/en.png 1x" />', 'javascript:x 1x'],
      ['<iframe i18n.src="@@u" src="/en.html"></iframe>', 'https://evil.example/'],
      ['<iframe i18n.src="@@u" src="https://video.example/en"></iframe>', '//evil.example/'],
      ['<embed i18n.code="@@u" code="/en.html" />', 'https://evil.example/']
    ])('does not give %s the URL %j, whichever the build', (template, u) => {
      const message = 'a URL running code, or loading a resource from an origin the message does not';
      expect(() => transformed(template, { locale: 'it', catalog: { u } })).toThrow(message);
      expect(() => transformed(template, { mode: 'runtime', sourceLocale: 'en', catalogs: { it: { u } } } as never)).toThrow(message);
    });

    it('keeps a URL the template writes itself', () => {
      const template = '<a i18n.href="@@u" href="javascript:void(0)">x</a>';
      expect(() => transformed(template, { locale: 'it', catalog: { u: 'javascript:void(0)' } })).not.toThrow();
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

  describe('a msg in an expression, which marks the messages of the code', () => {
    const template = '@import { msg } from \'@xaendar/i18n\'\n<button title="{ msg`Remove ${name()}` }">x</button>';

    it.each([
      ['a language', { locale: 'it', catalog: {}, missing: 'ignore' }],
      ['the source language', { locale: 'en' }],
      ['every language', { mode: 'runtime', sourceLocale: 'en', catalogs: { it: {} }, missing: 'ignore' }]
    ])('fails a build for %s, pointing at it', async (_build, options) => {
      const { client, diagnostics } = await build(template, options);

      expect(client).toBeUndefined();
      expect(diagnostics[0].message).toContain('msg marks a message of the code, and the ones a template writes are neither extracted nor translated');
      expect(template.slice(diagnostics[0].span!.start, diagnostics[0].span!.end)).toBe('msg');
    });

    it('is a text as any other in a project with no translation', async () => {
      expect((await build(template)).client).toContain('msg`Remove ${this.name()}`');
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

  it('writes a message without elements as one binding, its values in the order of the template', async () => {
    const { client, server, diagnostics } = await build('<h1 i18n="@@a">Hello,  { name() }!\n { a().b } it\'s { name() }</h1><p i18n="@@b">It\'s "on"</p>', RUNTIME);
    const call = '_translate(\'a\', ["Hello,  ",["name"],"!\\n ",["a_b"]," it\'s ",["name"]], [this.name(), this.a().b, this.name()])';

    expect(diagnostics).toEqual([]);
    expect(client!.match(/_translate\('a'.*\)/g)).toEqual([call]);
    expect(client).toContain('return _translate(\'b\', \'It\\\'s "on"\');');
    expect(client!.match(/const .*\$binding = /g)).toHaveLength(2);
    expect(server).toContain(`_escapeText(${call})`);
  });

  it('writes a @plural and a @select without elements as one binding, evaluating a value only for the text holding it', async () => {
    const { client, diagnostics } = await build('@plural (count(), \'@@b\') { @case (0) { None } @one { One } @other { { count() } of { { a: total() }.a } } }, @select (gender(), \'@@c\') { @case (\'f\') { She } @other { They } }', RUNTIME);

    expect(diagnostics).toEqual([]);
    expect(client).toContain('return _translateChoice(\'b\', [["count",0,{"=0":"None","one":"One","other":[["count"]," of ",["INTERPOLATION"]]}]], this.count(), { \'count\': () => this.count(), \'INTERPOLATION\': () => ({ a: this.total() }.a) });');
    expect(client).toContain('return _translateChoice(\'c\', [["gender",1,{"f":"She","other":"They"}]], this.gender());');
    // The category is read by the function
    expect(client!.match(/import .* from '@xaendar\/i18n';/g)).toEqual(['import { _translateChoice } from \'@xaendar/i18n\';']);
    expect(client).not.toContain('_switch(');
  });

  it('writes a message with elements as a @for over its parts, whose rows hold the elements of the template', async () => {
    const { client, server, diagnostics } = await build('<p i18n="@@a">See <a href="/" (click)="open_()">the { name() }</a></p>', RUNTIME);

    expect(diagnostics).toEqual([]);
    expect(client).toContain('return _messageParts(\'a\', \'["See ",[1,["the ",["name"]]]]\');');
    expect(client).toContain('return _partText(_read(context, 0, 5), { \'name\': () => this.name() });');
    expect(client).toContain('condition: [1]');
    expect(client).toContain('statics: [\'href\', \'/\']');
    expect(client!.match(/_for\(/g)).toHaveLength(1);
    expect(server).toContain('_forItems(_messageParts(\'a\', \'["See ",[1,["the ",["name"]]]]\'))');
  });

  it('writes the elements every catalog leaves in their places as the template does, with one binding for each text that changes', async () => {
    const template = '<p i18n="@@a">See <a href="/" (click)="open_()">the { name() }</a> <b>{ a() }</b>.</p>';
    const { client, server, diagnostics } = await build(template, { ...RUNTIME, catalogs: { it: { a: 'Vedi <1>{name}</1> <2>{a}</2>.' }, fr: { a: 'Voir {name} <1>ici</1> <2>{a}</2>.' }, de: {} } });

    expect(diagnostics).toHaveLength(1);
    expect(client!.match(/_messageText\(.*\)/g)).toEqual(['_messageText(\'a\', 0, \'See \', { \'name\': () => this.name() })', '_messageText(\'a\', 1, ["the ",["name"]], { \'name\': () => this.name() })']);
    expect(client).toContain('return this.a();');
    expect(client).not.toMatch(/_for|_switch|_messageParts/);
    expect(server!.match(/_messageText\(/g)).toHaveLength(2);
    expect(server).toContain('</b>.');
  });

  it('calls the messages by the names of the build, and the errors by their ids', async () => {
    const template = '<p i18n="@@a" i18n.title="@@b" title="B">A</p>@plural (count(), \'@@c\') { @one { <i>x</i> } @other { y } }<p i18n="@@d">D</p>';
    const options = { ...RUNTIME, names: { a: 'k3f', b: '9ab', c: 'x1y' } };
    const { client } = await build(template, options);

    expect(client!.match(/_(?:translate|choiceParts)\('\w*'/g)!.sort()).toEqual(['_choiceParts(\'x1y\'', '_translate(\'\'', '_translate(\'9ab\'', '_translate(\'k3f\'']);
    expect((await build('<p i18n="@@a">A</p>', { ...options, catalogs: { it: { a: '{x}' } } })).diagnostics[0]).toMatchObject({ message: expect.stringContaining('The translation of the message "a"') });
  });

  it('keeps the whitespace of the template in a text every catalog writes alike, which it does not tell apart', async () => {
    const template = '<p i18n="@@a">\n  See\n  <a href="/">it</a>,\n  <b>{ a() }</b>\n  .\n</p>';
    const { client } = await build(template, { ...RUNTIME, catalogs: { it: { a: 'Vedi <1>questo</1>, <2>{a}</2> .' } } });

    expect(client!.match(/_messageText\(.*\)/g)).toEqual(['_messageText(\'a\', 0, \'\\n  See\\n  \')', '_messageText(\'a\', 1, \'it\')']);
    expect(client).toContain("',\\n  '");
    expect(client).toContain("'\\n  .\\n'");
  });

  it('tells apart two texts of a <pre> by their whitespace', async () => {
    const { client } = await build('<pre i18n="@@a">See  <a href="/">it</a>,\n  now</pre>', { ...RUNTIME, catalogs: { it: { a: 'See  <1>it</1>, now' } } });

    expect(client!.match(/_messageText\(.*\)/g)).toEqual(['_messageText(\'a\', 2, \',\\n  now\')']);
  });

  it('writes a message with elements no catalog translates as the template does', async () => {
    const { client } = await build('<p i18n="@@a">See <a href="/">the <b>file</b></a></p>', { ...RUNTIME, catalogs: { it: {} }, missing: 'ignore' });

    expect(client).not.toContain('@xaendar/i18n');
  });

  it('keeps the @for for a message whose elements a language moves or nests, or one declaring an element ref', async () => {
    const template = '<p i18n="@@a">See <a href="/">a</a> <b>b</b></p>';

    for (const a of ['<2>b</2> <1>a</1>', '<1>a <2>b</2></1>']) {
      expect((await build(template, { ...RUNTIME, catalogs: { it: { a } } })).client).toContain('_messageParts(');
    }
    expect((await build(template.replace('<b>', '<b #bold>'), { ...RUNTIME, catalogs: { it: { a: 'Vedi <1>a</1> <2>b</2>' } } })).client).toContain('_messageParts(');
  });

  it('holds a place for an element and an interpolation wherever a language writes it', async () => {
    const template = '<p i18n="@@a">{ a() } <a href="/">x</a> <b>y</b></p>';
    const alone = await build(template, RUNTIME);
    const nested = await build(template, { ...RUNTIME, catalogs: { it: { a: '<1>x <2>y {a}</2></1>' }, fr: { a: '{a}<2>y</2><1>x</1>' } } });

    expect(alone.client!.match(/tagName: '[ab]'/g)).toHaveLength(2);
    expect(alone.client).not.toContain('_contentParts');
    expect(nested.diagnostics).toEqual([]);
    expect(nested.client).toContain('return _contentParts(_read(context, 1, 5));');
    // <b> at the top and inside <a>, whose interpolation is only there
    expect(nested.client!.match(/tagName: '[ab]'/g)).toEqual(['tagName: \'a\'', 'tagName: \'b\'', 'tagName: \'b\'']);
    expect(nested.client!.match(/'a': \(\) => this\.a\(\)/g)).toHaveLength(1);
  });

  it('gives its variables names no expression of the message reads', async () => {
    const { client, diagnostics } = await build('<p i18n="@@a">See <a title="{ __part }">{ __part$index }</a></p>', RUNTIME);

    expect(diagnostics).toEqual([]);
    expect(client).toContain('variables: [\'___part\']');
    expect(client).toContain('this.__part;');
    expect(client).toContain('() => this.__part$index');
  });

  it('puts the node where the block is, with its span, and the one of what each node replaces', () => {
    const template = '<i>a</i>@if (a()) { @plural (count()) { @one { <b>x</b> } @other { <b>y</b> z } } }<p i18n>See { a() } <u>c</u></p>';
    const [, condition, paragraph] = transformed(template, { mode: 'runtime', sourceLocale: 'en', missing: 'ignore' }) as [ElementNode, Extract<ASTNode, { type: ASTNodeType.If }>, ElementNode];
    const [block] = condition.children as [Extract<ASTNode, { type: ASTNodeType.For }>];
    const [content] = paragraph.children as [Extract<ASTNode, { type: ASTNodeType.For }>];

    expect(block.type).toBe(ASTNodeType.For);
    expect(block).not.toHaveProperty('extension');
    expect(template.slice(block.span.start, block.span.end)).toMatch(/^@plural .*\}$/);
    expect(template.slice(content.span.start, content.span.end)).toBe('See { a() } <u>c</u>');
    const [{ children: cases }] = content.children as [Extract<ASTNode, { type: ASTNodeType.Switch }>];
    expect(cases.map(({ condition: values, children: [child] }) => [values, template.slice(child.span.start, child.span.end)])).toEqual([
      [['1'], '<u>c</u>'],
      [['\'a\''], 'a() }'],
      [null, 'See { a() } <u>c</u>']
    ]);
  });

  it('points at the expression of the template an error of the generators is about', async () => {
    const template = '<template row()>a</template><template row()>b</template><p i18n="@@a">Rows: { row }</p>';
    const { diagnostics } = await build(template, RUNTIME);

    expect(diagnostics[0].message).toContain('Template "row" is declared more than once');
    expect(template.slice(diagnostics[0].span!.start, diagnostics[0].span!.end)).toBe('row');
  });

  describe('an element ref declared in a message', () => {
    it('is read by the element and by what it holds, whatever the other scopes declare', async () => {
      const template = '<p i18n="@@a">See <input #field (input)="set_(field.value)" (blur)="field.focus()" /></p>@if (a()) { <input #field />{ field.value }{ other }<i (click)="field.focus()" (blur)="b()"></i> }';

      expect((await build(template, RUNTIME)).diagnostics).toEqual([]);
      // Out of the scope of the message, a member of the component
      expect((await build('@if (a()) { <p i18n="@@a">See <input #field /></p> }{ field }', RUNTIME)).client).toContain('return this.field;');
    });

    it.each([
      ['an expression', '<p i18n="@@a">See <input #field /></p>{ field.value }', 'field'],
      ['an event', '<p i18n="@@a">See <input #field /></p><b (click)="field.focus()"></b>', 'field.focus'],
      ['another element of the message', '<p i18n="@@a">See <input #field /> <b>{ field.value }</b></p>', 'field'],
      ['the message', '@plural (count(), \'@@b\') { @other { <input #field /> { field.value } } }', 'field']
    ])('cannot be read by %s, which renders apart from it', async (_name, template, read) => {
      const { client, diagnostics } = await build(template, RUNTIME);

      expect((await build(template)).diagnostics).toEqual([]);
      expect(client).toBeUndefined();
      expect(diagnostics[0].message).toContain('The element ref #field is declared by an element of a message, which a build holding every locale renders again');
      expect(template.slice(diagnostics[0].span!.start, diagnostics[0].span!.end)).toBe(read);
    });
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
