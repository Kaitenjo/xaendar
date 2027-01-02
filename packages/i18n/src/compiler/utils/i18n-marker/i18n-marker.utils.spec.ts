import { parseTemplate, TemplateError } from '@xaendar/compiler';
import { createRegistry, type ElementNode } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../../constants/i18n-extension.constant';
import { getI18nData } from '../i18n-data/i18n-data.utils';
import { parseI18nValue } from './i18n-marker.utils';

const registry = createRegistry([i18nExtension]);
const parse = (template: string) => parseTemplate(template, registry);
const parseElement = (template: string) => parse(template)[0] as ElementNode;
const span = { start: 3, end: 9 };

describe('parseI18nValue', () => {
  it.each([
    ['', { span }],
    ['   ', { span }],
    ['description', { description: 'description', span }],
    ['meaning|description', { meaning: 'meaning', description: 'description', span }],
    ['meaning|description@@some.id', { meaning: 'meaning', description: 'description', id: 'some.id', span }],
    ['@@id-1', { id: 'id-1', span }],
    ['description@@id', { description: 'description', id: 'id', span }],
    ['meaning|@@id', { meaning: 'meaning', id: 'id', span }],
    ['|description', { description: 'description', span }],
    ['a|b|c', { meaning: 'a', description: 'b|c', span }],
    ['  a  |  b  @@  c:d_e.f-g  ', { meaning: 'a', description: 'b', id: 'c:d_e.f-g', span }],
    ['a@@b@@c', { description: 'a@@b', id: 'c', span }],
    ['description@@', { description: 'description', span }],
    ['\u00a0a\u00a0|\u00a0b', { meaning: '\u00a0a\u00a0', description: '\u00a0b', span }]
  ])('reads %j', (value, marker) => {
    expect(parseI18nValue(value, span)).toStrictEqual(marker);
  });

  it.each([['a@@b c'], ['a@@é'], ['@@a/b'], ['@@a\u00a0']])('rejects the id of %j', value => {
    expect(() => parseI18nValue(value, span)).toThrow('is not a valid id of a message: write the id after @@ with letters, digits and _ . : - only');
  });
});

describe('takeI18n', () => {
  it('takes the i18n attribute out of the attributes into the marker of the element', () => {
    const node = parseElement('<h1 i18n="meaning|description@@id" class="a">Hi</h1>');
    expect(node.attributes.map(({ name }) => name)).toEqual(['class']);
    expect(getI18nData(node)?.i18n).toEqual({ meaning: 'meaning', description: 'description', id: 'id', span: { start: 4, end: 34 } });
    expect(getI18nData(node)?.i18nAttributes).toBeUndefined();
  });

  it('reads a bare i18n as an empty marker', () => {
    const node = parseElement('<h1 i18n>Hi</h1>');
    expect(getI18nData(node)?.i18n).toEqual({ span: { start: 4, end: 8 } });
    expect(node.attributes).toEqual([]);
  });

  it('takes the i18n.<attribute> attributes out of the attributes', () => {
    const node = parseElement('<button i18n.title="The title@@t" title="Close" i18n.aria-label aria-label="x" type="button">Go</button>');
    expect(node.attributes.map(({ name }) => name)).toEqual(['title', 'aria-label', 'type']);
    expect(getI18nData(node)?.i18n).toBeUndefined();
    expect(getI18nData(node)?.i18nAttributes).toEqual([
      { description: 'The title', id: 't', attribute: 'title', span: { start: 8, end: 33 } },
      { attribute: 'aria-label', span: { start: 48, end: 64 } }
    ]);
  });

  it.each([
    '<button i18n.onclick onclick="go()">x</button>',
    '<iframe i18n.srcdoc srcdoc="<p>x</p>"></iframe>',
    '<iframe i18n.sandbox sandbox="allow-forms"></iframe>',
    '<meta http-equiv="refresh" i18n.content content="0;url=/en" />',
    '<set attr.attributeName="href" i18n.to to="#a" />',
    '<set i18n.to to="#a" @if (on) { fill="freeze" @switch (mode) { @case (1) { attributeName="href" } } } />'
  ])('refuses an attribute the browser runs or applies: %s', template => {
    expect(() => parseElement(template)).toThrow('which is not a text for a page to show');
  });

  it('marks the content of a <meta>, and an input of a component named like a listener', () => {
    expect(getI18nData(parseElement('<meta name="description" i18n.content content="Teas" />'))?.i18nAttributes).toHaveLength(1);
    expect(getI18nData(parseElement('<animate i18n.to to="Red" @if (on) { attributeName="fill" } />'))?.i18nAttributes).toHaveLength(1);
    expect(getI18nData(parseElement('<x-toggle i18n.on-label on-label="On" />'))?.i18nAttributes).toHaveLength(1);
  });

  it('marks an attribute bound to a template literal with words and values', () => {
    expect(getI18nData(parseElement('<button i18n.title title="{ `Remove ${ name() }` }">x</button>'))?.i18nAttributes).toHaveLength(1);
    expect(getI18nData(parseElement('<button i18n.title attr.title="{ `${ count() } left` }">x</button>'))?.i18nAttributes).toHaveLength(1);
  });

  it('marks the content and the attributes of an element together', () => {
    const node = parseElement('<a i18n i18n.title="d" title="Go">Home</a>');
    expect(getI18nData(node)?.i18n).toBeDefined();
    expect(getI18nData(node)?.i18nAttributes).toHaveLength(1);
  });

  it('reserves the attribute on a component and on an element with a scope too', () => {
    const [component] = parse('<my-card i18n="d"><b>Hi</b></my-card>') as ElementNode[];
    expect(getI18nData(component)?.i18n).toBeDefined();
    expect(component.attributes).toEqual([]);
  });

  it('matches the attribute marked in any case and through attr.', () => {
    expect(getI18nData(parseElement('<a i18n.TITLE="d" title="Go">x</a>'))?.i18nAttributes).toHaveLength(1);
    expect(getI18nData(parseElement('<a i18n.title="d" attr.TITLE="Go">x</a>'))?.i18nAttributes).toHaveLength(1);
  });

  it('leaves the other attributes named like a marker', () => {
    const node = parseElement('<a i18nx="1" i18n-x="2" attr.i18n="3" i18n_x="4">x</a>');
    expect(node.attributes.map(({ name }) => name)).toEqual(['i18nx', 'i18n-x', 'attr.i18n', 'i18n_x']);
    expect(getI18nData(node)).toBeUndefined();
  });

  it('leaves the inputs of a directive named i18n', () => {
    const node = parseElement('<a @@tip(i18n="x")>x</a>');
    expect(getI18nData(node)).toBeUndefined();
  });

  it.each([
    ['I18N', '<h1 I18N>Hi</h1>', '"I18N" is read by the parser of the browser in lower case, and a template names i18n so: write i18n'],
    ['I18n.title', '<a I18n.title title="x">Hi</a>', '"I18n.title" is read by the parser of the browser in lower case, and a template names i18n so: write i18n.title'],
    ['I18N on a component', '<my-card I18N>Hi</my-card>', 'write i18n'],
    ['I18N in a branch of a conditional binding', '<a @if (a()) { I18N="x" }>Hi</a>', 'write i18n'],
    ['twice', '<h1 i18n i18n="a">Hi</h1>', 'Attribute "i18n" is written more than once on <h1>'],
    ['i18n.x twice', '<a i18n.title i18n.TITLE title="x">Hi</a>', 'Attribute "i18n.TITLE" is written more than once on <a>'],
    ['bound', '<h1 i18n="{ description }">Hi</h1>', 'i18n on <h1> must be static, e.g. i18n="description@@id"'],
    ['i18n.x bound', '<a i18n.title="{ description }" title="x">Hi</a>', 'i18n.title on <a> must be static'],
    ['written by a branch', '<h1 @if (a()) { i18n="d" }>Hi</h1>', 'i18n of <h1> cannot be written by a branch'],
    ['i18n.x written by a branch', '<h1 @if (a()) { i18n.title="d" }>Hi</h1>', 'i18n.title of <h1> cannot be written by a branch'],
    ['written by a nested branch', '<h1 @if (a()) { @if (b()) { i18n="d" } }>Hi</h1>', 'i18n of <h1> cannot be written by a branch'],
    ['written by a branch of a switch', '<h1 @switch (a()) { @case (1) { i18n="d" } }>Hi</h1>', 'i18n of <h1> cannot be written by a branch'],
    ['on a <template>', '<template i18n><p>x</p></template>', 'A <template> cannot be marked with i18n'],
    ['on a <template> declaring a template', '<template row() i18n.title>x</template>', 'A <template> cannot be marked with i18n'],
    ['i18n. without a name', '<a i18n. title="x">Hi</a>', 'i18n. names no attribute: write i18n. followed by the name of the attribute holding the message'],
    ['i18n.x without x', '<a i18n.title>Hi</a>', 'i18n.title marks the attribute title, which <a> does not write: add title="…"'],
    ['i18n.x with x written by a branch', '<a i18n.title @if (a()) { title="x" }>Hi</a>', 'which <a> does not write'],
    ['i18n.x with x bound', '<a i18n.title title="{ text() }">Hi</a>', 'i18n.title marks the attribute title of <a>, whose value is an expression: write the message in it as a template literal with its words and its values, e.g. title="{ `Remove ${ name() }` }"'],
    ['i18n.x with x a concatenation', '<a i18n.title title="{ \'Remove \' + name() }">Hi</a>', 'whose value is an expression: write the message in it as a template literal'],
    ['i18n.x with x a template literal without values', '<a i18n.title title="{ `Close` }">Hi</a>', 'or as static text, e.g. title="Close"'],
    ['i18n.x with x a template literal without words', '<a i18n.title title="{ `${ a() } ${ b() }` }">Hi</a>', 'a template literal with its words'],
    ['i18n.x with x a URL with values', '<a i18n.href href="{ `/en/${ id() }` }">Hi</a>', 'i18n.href marks the attribute href of <a>, whose value is a URL bound to an expression'],
    ['i18n.x with x a resource with values', '<iframe i18n.src src="{ `/en/${ id() }` }"></iframe>', 'whose value is a URL bound to an expression'],
    ['i18n.x with x bare', '<a i18n.title title>Hi</a>', 'i18n.title marks the attribute title of <a>, whose value is missing'],
    ['i18n.x marking another marker', '<a i18n.i18n.x i18n.x="d">Hi</a>', 'which <a> does not write'],
    ['an invalid id', '<h1 i18n="d@@a b">Hi</h1>', '"a b" is not a valid id of a message']
  ])('throws for %s', (_description, template, message) => {
    expect(() => parse(template)).toThrow(message);
  });

  it('reports an error on the marker', () => {
    const template = '<h1 class="a" i18n="d@@a b">Hi</h1>';
    try {
      parse(template);
    } catch (error) {
      expect((error as TemplateError).span).toEqual({ start: 14, end: 27 });
      return;
    }

    expect.unreachable();
  });
});

describe('assertI18nMessage', () => {
  it.each([
    ['text', '<h1 i18n>Hi</h1>'],
    ['text with an interpolation', '<h1 i18n>Hello, { name() }!</h1>'],
    ['an element holding the text', '<p i18n>Click <a href="/x"><b>here</b></a></p>'],
    ['a nested element with a conditional binding', '<p i18n>a <b @if (x()) { class="y" }>b</b></p>'],
    ['a nested element with a ref and an event', '<p i18n>a <button #b (click)="go()">b</button></p>'],
    ['a nested empty element', '<p i18n>a<br />b</p>'],
    ['the text in a nested element only', '<p i18n><b>{ a() }</b><i>text</i></p>'],
    ['a text of no-break spaces', '<p i18n>\u00a0</p>'],
    ['markers on the attributes of a nested element... of another message', '<p>a <b i18n>b</b> <i i18n.title="t" title="x">c</i></p>'],
    ['a marked element in a block', '@if (a()) { <h1 i18n>Hi</h1> }'],
    ['a self-closing element marked on its attribute', '<img i18n.alt alt="A cat" />']
  ])('accepts %s', (_description, template) => {
    expect(() => parse(template)).not.toThrow();
  });

  it.each([
    ['no content', '<h1 i18n></h1>', '<h1> is marked with i18n but holds no text'],
    ['a self-closing element', '<img i18n />', '<img> is marked with i18n but holds no text'],
    ['only an interpolation', '<h1 i18n>{ name() }</h1>', '<h1> is marked with i18n but holds no text'],
    ['only elements without text', '<h1 i18n><b>{ a() }</b><i></i></h1>', '<h1> is marked with i18n but holds no text'],
    ['a block', '<h1 i18n>a @if (b()) { c }</h1>', 'A message holds only text, interpolations and elements'],
    ['a block in a nested element', '<h1 i18n>a <b>@for (i of items(); track i) { x }</b></h1>', 'A message holds only text, interpolations and elements'],
    ['a @let', '<h1 i18n>a @let x = 1;</h1>', 'A message holds only text, interpolations and elements'],
    ['a @render', '<template t()>x</template><h1 i18n>a @render t()</h1>', 'A message holds only text, interpolations and elements'],
    ['a template', '<h1 i18n>a <template t()>x</template></h1>', 'A message holds only text, interpolations and elements'],
    ['a nested marked element', '<h1 i18n>a <b i18n>b</b></h1>', '<b> cannot be marked with i18n inside the message of <h1>'],
    ['a nested element with a structural directive', '<h1 i18n>a <b *hasRole>b</b></h1>', '<b> cannot apply a structural directive inside the message of <h1>'],
    ['a nested element with a structural conditional binding', '<h1 i18n>a <b @if (x()) { *hasRole }>b</b></h1>', 'cannot apply a structural directive']
  ])('throws for %s', (_description, template, message) => {
    expect(() => parse(template)).toThrow(message);
  });
});
