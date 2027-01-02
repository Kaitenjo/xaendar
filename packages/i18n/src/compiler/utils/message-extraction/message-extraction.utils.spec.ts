import { parseTemplate } from '@xaendar/compiler';
import { ASTNodeType, createRegistry, defineExtension, EXTENSION_API_VERSION, type ElementNode, type ExtensionNode } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../../constants/i18n-extension.constant';
import type { I18nMessage } from '../../types/i18n-message.type';
import { digest } from '../digest/digest.utils';
import { collectMessageSites, extractMessages, findConflictingMessages, findMarkedAttribute } from './message-extraction.utils';

const registry = createRegistry([i18nExtension]);
const extract = (template: string) => extractMessages(parseTemplate(template, registry));
const texts = (template: string) => extract(template).map(({ text }) => text);

describe('extractMessages', () => {
  it('reads the message of an attribute bound to a template literal, its values placeholders', () => {
    const [message] = extract('<button i18n.title="d@@remove" title="{ `  Remove  {${ user()?.name ?? \'you\' }} on ${ formatDate(day()) }, ${ user()?.name ?? \'you\' }` }">x</button>');

    expect(message).toMatchObject({ id: 'remove', kind: 'attribute', attribute: 'title', text: 'Remove \\{{user_name}\\} on {day}, {user_name}' });
    expect(message.placeholders).toEqual([
      { name: 'user_name', kind: 'interpolation', expression: 'user()?.name ?? \'you\'' },
      { name: 'day', kind: 'interpolation', expression: 'formatDate(day())' }
    ]);
  });

  it('reads the marked attribute of an element inside a message as a message after it', () => {
    expect(extract('<label i18n>Name <input i18n.placeholder placeholder="Ann" /></label>@plural (n()) { @other { { n() } <a i18n.title title="Go">x</a> } }').map(({ kind, text }) => [kind, text])).toEqual([
      ['text', 'Name <1/>'], ['attribute', 'Ann'], ['plural', '{n, plural, other {{n} <1>x</1>}}'], ['attribute', 'Go']
    ]);
  });

  it('extracts nothing from a template with no marker', () => {
    expect(extract('<h1>Hello</h1> @if (a()) { <p title="x">b</p> }')).toEqual([]);
  });

  it('walks the blocks of the other extensions as their registry says', () => {
    const template = '@hold (name) { <h1 i18n>Hello</h1> } @rest { <p i18n.title title="Bye">x</p> }';
    const holder = defineExtension({
      name: '@acme/hold',
      apiVersion: EXTENSION_API_VERSION,
      lexer: { blocks: [{ keyword: 'hold', branches: [{ keyword: 'rest' }] }] },
      typeCheck: { hold: () => [] },
      clientGenerator: { hold: async () => undefined }
    });
    const both = createRegistry([i18nExtension, holder]);
    const hiding = createRegistry([i18nExtension, { ...holder, walk: { hold: () => ({ expressions: [], scopes: [] }) } }]);

    expect(extractMessages(parseTemplate(template, both), both).map(({ text }) => text)).toEqual(['Hello', 'Bye']);
    expect(extractMessages(parseTemplate(template, hiding), hiding)).toEqual([]);
  });

  it('extracts the message of the content of an element', () => {
    const template = '<h1 i18n="greeting|The title of the home page">Hello</h1>';
    const [message] = extract(template);
    expect(message).toEqual({
      id: digest('greeting\u241FHello'),
      kind: 'text',
      text: 'Hello',
      meaning: 'greeting',
      description: 'The title of the home page',
      explicitId: false,
      placeholders: [],
      span: { start: 4, end: template.indexOf('>') }
    });
    expect(message).not.toHaveProperty('attribute');
  });

  it('hashes the text alone for a message with no meaning, never the description', () => {
    const [described] = extract('<h1 i18n="a description">Hello</h1>');
    const [bare] = extract('<h1 i18n>Hello</h1>');
    expect(described.id).toBe(digest('Hello'));
    expect(bare.id).toBe(digest('Hello'));
    expect(described).not.toHaveProperty('meaning');
    expect(bare).not.toHaveProperty('description');
  });

  it('tells a text apart by its meaning', () => {
    const [verb, noun] = [...extract('<b i18n="verb|">Open</b>'), ...extract('<b i18n="noun|">Open</b>')];
    expect(verb.id).not.toBe(noun.id);
  });

  it('takes the id the marker names', () => {
    const [message] = extract('<h1 i18n="d@@home.title">Hello</h1>');
    expect(message).toMatchObject({ id: 'home.title', explicitId: true, text: 'Hello' });
  });

  it('extracts the message of an attribute, in the order of the markers', () => {
    const messages = extract('<button i18n.title="The title" i18n i18n.aria-label="meaning|" title="Close\n  the   dialog" aria-label="A {b}">Go</button>');
    expect(messages.map(({ kind, attribute, text }) => [kind, attribute, text])).toEqual([
      ['attribute', 'title', 'Close the dialog'],
      ['text', undefined, 'Go'],
      ['attribute', 'aria-label', 'A \\{b\\}']
    ]);
    expect(messages[0]).toMatchObject({ id: digest('Close the dialog'), explicitId: false, placeholders: [], description: 'The title' });
    expect(messages[2]).toMatchObject({ id: digest('meaning\u241FA \\{b\\}'), meaning: 'meaning' });
  });

  it('reads the attribute written with attr. and in any case', () => {
    expect(texts('<a i18n.title attr.title="Go home">x</a>')).toEqual(['Go home']);
    expect(texts('<a i18n.TITLE title="Go">x</a>')).toEqual(['Go']);
  });

  it('decodes the character references of an attribute', () => {
    expect(texts('<a i18n.title title="a &amp; b">x</a>')).toEqual(['a & b']);
  });

  it('walks the whole template in document order', () => {
    const template = `
      <h1 i18n>One</h1>
      @if (a()) {
        <p i18n>Two</p>
      } @else {
        <p i18n>Three</p>
      }
      @for (item of items(); track item) {
        <li i18n>Four</li>
      } @empty {
        <li i18n>Five</li>
      }
      @switch (a()) { @case (1) { <b i18n>Six</b> } @default { <b i18n>Seven</b> } }
      @try { <i i18n>Eight</i> } @catch (e) { <i i18n>Nine</i> }
      @defer { <u i18n>Ten</u> } @placeholder { <u i18n>Eleven</u> } @loading { <u i18n>Twelve</u> } @error { <u i18n>Thirteen</u> }
      @await (r()) { <s i18n>Fourteen</s> } @loading { <s i18n>Fifteen</s> } @error (e) { <s i18n>Sixteen</s> }
      @hydrate (idle) { <em i18n>Seventeen</em> }
      @client { <em i18n>Eighteen</em> } @placeholder { <em i18n>Nineteen</em> }
      <template row()><td i18n>Twenty</td></template>
      <template><td i18n>Twenty-one</td></template>
      <section *hasRole><h2 i18n>Twenty-two</h2></section>
      <h3 i18n>Twenty-three</h3>
    `;
    expect(texts(template)).toEqual(['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty', 'Twenty-one', 'Twenty-two', 'Twenty-three']);
  });

  it('extracts the messages of the elements inside an element with a marked attribute', () => {
    expect(texts('<div i18n.title title="Outer"><p i18n>Inner</p></div>')).toEqual(['Outer', 'Inner']);
  });

  it('collapses the whitespace of the texts, across the lines and the placeholders', () => {
    expect(texts('<p i18n>\n    Hello,   \n  { name() }  and\n\t<b>  you\n </b>  \n</p>')).toEqual(['Hello, {name} and <1> you </1>']);
  });

  it.each([
    ['a <pre>, but for the line break the parser of HTML drops', '<pre i18n>\nCoffee      2.50\n  Tea  { price() } \n</pre>', 'Coffee      2.50\n  Tea  {price} \n'],
    ['a <textarea>', '<textarea i18n>  Dear\n\n  Ada </textarea>', '  Dear\n\n  Ada '],
    ['an element inside a <pre>', '<pre>a <b i18n> two  <i>spaces  </i></b></pre>', ' two  <1>spaces  </1>'],
    ['the <pre> a message holds, not the one around it', '<div i18n>\n  Run:\n  <pre>npm  ci\nnpm test</pre>\n  twice  </div>', 'Run: <1>npm  ci\nnpm test</1> twice']
  ])('keeps the whitespace of %s', (_, template, text) => {
    expect(texts(template)).toEqual([text]);
  });

  it('keeps the whitespace a branch of a block inside a <pre> renders, and tidies the one of what follows the <pre>', () => {
    const block = '@plural (n()) { @one { 1  file } @other { { n() }  files } }';

    expect(texts(`<pre>${block}</pre><p>${block}</p>`)).toEqual(['{n, plural, one {1  file} other {{n}  files}}', '{n, plural, one {1 file} other {{n} files}}']);
  });

  it('gives the message of a <pre> the text and the id it has in a file whose lines end as on Windows', () => {
    const template = '<pre i18n>one\n  two</pre>';
    const [{ id, text }] = extract(template);

    expect(extract(template.replaceAll('\n', '\r\n'))).toMatchObject([{ id, text }]);
  });

  it('joins the whitespace around a comment', () => {
    expect(texts('<p i18n>one <!-- and --> two</p>')).toEqual(['one two']);
  });

  it('keeps the characters that are not ASCII whitespace', () => {
    expect(texts('<p i18n>\u00a0a\u00a0\u00a0b</p>')).toEqual(['\u00a0a\u00a0\u00a0b']);
  });

  it('escapes \\, {, } and < in the texts', () => {
    expect(texts('<p i18n>a \\ b &lbrace;c&rbrace; &lt;d> { \'{x}\' }</p>')).toEqual(['a \\\\ b \\{c\\} \\<d> {INTERPOLATION}']);
  });

  it('names the interpolations after their expressions', () => {
    const [message] = extract('<p i18n>{ user.name } {   user . age } { user.getName() } { count() + 1 } { total } end</p>');
    expect(message.text).toBe('{user_name} {user_age} {user_getName} {INTERPOLATION} {total} end');
    expect(message.placeholders).toEqual([
      { name: 'user_name', kind: 'interpolation', expression: 'user.name' },
      { name: 'user_age', kind: 'interpolation', expression: 'user . age' },
      { name: 'user_getName', kind: 'interpolation', expression: 'user.getName()' },
      { name: 'INTERPOLATION', kind: 'interpolation', expression: 'count() + 1' },
      { name: 'total', kind: 'interpolation', expression: 'total' }
    ]);
  });

  it('gives the same expression one placeholder, and different expressions of one name a number', () => {
    const [message] = extract('<p i18n>{ a.b } { a . b } { a.b() } { a.b() } { 1 + 1 } { 2 } { 1+1 } { x } { x as string } end</p>');
    expect(message.text).toBe('{a_b} {a_b} {a_b_1} {a_b_1} {INTERPOLATION} {INTERPOLATION_1} {INTERPOLATION} {x} {x} end');
    expect(message.placeholders.map(({ name }) => name)).toEqual(['a_b', 'a_b_1', 'INTERPOLATION', 'INTERPOLATION_1', 'x']);
  });

  it('keeps the names of the placeholders apart whatever the expressions', () => {
    const [message] = extract('<p i18n>{ a } {  a() } { a_1 } { a_1() } { a_1_1 } end</p>');
    const names = message.placeholders.map(({ name }) => name);
    expect(new Set(names).size).toBe(5);
    expect(names).toEqual(['a', 'a_1', 'a_1_1', 'a_1_2', 'a_1_1_1']);
  });

  it('tells two expressions apart when a string differs by its whitespace', () => {
    const [message] = extract('<p i18n>{ \'a b\' } { \'ab\' } { \'a b\' } end</p>');
    expect(message.text).toBe('{INTERPOLATION} {INTERPOLATION_1} {INTERPOLATION} end');
  });

  it('writes the nested elements in the order they open, numbered from 1', () => {
    const [message] = extract('<p i18n>Click <a href="/x">the <b>bold</b> link</a><br />or <button>{ label() }</button> <i></i></p>');
    expect(message.text).toBe('Click <1>the <2>bold</2> link</1><3/>or <4>{label}</4> <5/>');
    expect(message.placeholders).toEqual([
      { name: '1', kind: 'element', tag: 'a', empty: false },
      { name: '2', kind: 'element', tag: 'b', empty: false },
      { name: '3', kind: 'element', tag: 'br', empty: true },
      { name: '4', kind: 'element', tag: 'button', empty: false },
      { name: 'label', kind: 'interpolation', expression: 'label()' },
      { name: '5', kind: 'element', tag: 'i', empty: true }
    ]);
  });

  it('lists the placeholders in the order they first appear', () => {
    const [message] = extract('<p i18n>{ a } <b>{ b }</b> { a } <i>{ c }</i> end</p>');
    expect(message.placeholders.map(({ name }) => name)).toEqual(['a', '1', 'b', '2', 'c']);
  });

  it('numbers the elements of each message from 1', () => {
    const [first, second] = extract('<p i18n>a <b>b</b></p><p i18n>c <b>d</b></p>');
    expect(first.text).toBe(second.text.replace('c', 'a').replace('d', 'b'));
    expect(second.placeholders).toEqual([{ name: '1', kind: 'element', tag: 'b', empty: false }]);
  });

  it('shares the text of two messages through their id', () => {
    const [first, second] = extract('<p i18n>Hello</p><p i18n="a description">  Hello </p>');
    expect(first.id).toBe(second.id);
  });

  it('throws on a msg an expression reads, whose text it would leave out, unlike the function the editor uses', () => {
    const template = '@import { msg } from \'@xaendar/i18n\'\n<h1 i18n>Hello</h1><p>{ msg`Bye` }</p>';
    const start = template.indexOf('msg`Bye');

    expect(() => extract(template)).toThrow(expect.objectContaining({ message: expect.stringContaining('msg marks a message of the code'), cause: { start, end: start + 3 } }));
    expect(collectMessageSites(parseTemplate(template, registry), registry).map(({ message }) => message.text)).toEqual(['Hello']);
  });
});

describe('extractMessages of a @plural and a @select', () => {
  it('writes a @plural as one message in ICU MessageFormat, its selector named as an interpolation', () => {
    const template = '@plural (cart.count) {\n  @case (0) { Your cart is empty }\n  @one { One item in your cart }\n  @other { {cart.count} items in your cart, <b>{cart.total}</b> in total }\n}';
    const [message] = extract(template);

    expect(message).toEqual({
      id: digest('{cart_count, plural, =0 {Your cart is empty} one {One item in your cart} other {{cart_count} items in your cart, <1>{cart_total}</1> in total}}'),
      kind: 'plural',
      text: '{cart_count, plural, =0 {Your cart is empty} one {One item in your cart} other {{cart_count} items in your cart, <1>{cart_total}</1> in total}}',
      explicitId: false,
      placeholders: [
        { name: 'cart_count', kind: 'interpolation', expression: 'cart.count' },
        { name: '1', kind: 'element', tag: 'b', empty: false },
        { name: 'cart_total', kind: 'interpolation', expression: 'cart.total' }
      ],
      span: { start: 0, end: template.indexOf(')') }
    });
    expect(message).not.toHaveProperty('meaning');
  });

  it('writes the branches in canonical order whatever the order of the template: the cases, the categories, the other', () => {
    expect(texts('@plural (n) { @other { o } @many { m } @case (5) { c5 } @one { i } @zero { z } @case (1.50) { c15 } @few { f } @two { t } }')).toEqual([
      '{n, plural, =5 {c5} =1.5 {c15} zero {z} one {i} two {t} few {f} many {m} other {o}}'
    ]);
  });

  it('writes a @select as one message, its keys as written then the other', () => {
    const [message] = extract('@select (user.gender()) { @other { They } @case ("male") { He } @case (\'female\') { She } }');

    expect(message).toMatchObject({ kind: 'select', text: '{user_gender, select, male {He} female {She} other {They}}', placeholders: [{ name: 'user_gender', kind: 'interpolation', expression: 'user.gender()' }] });
  });

  it('names the selector as an interpolation, and shares its placeholder with a branch writing the same expression', () => {
    expect(extract('@plural (a + b) { @other { { a + b } { a + b } } }')[0]).toMatchObject({
      text: '{INTERPOLATION, plural, other {{INTERPOLATION} {INTERPOLATION}}}',
      placeholders: [{ name: 'INTERPOLATION', kind: 'interpolation', expression: 'a + b' }]
    });
    expect(extract('@plural (a) { @one { { a } } @other { { b } } }')[0].placeholders.map(({ name }) => name)).toEqual(['a', 'b']);
    // A different expression the name of which is taken gets a number
    expect(texts('@plural (a.b) { @other { { a_b } } }')).toEqual(['{a_b, plural, other {{a_b_1}}}']);
  });

  it('numbers the elements through the whole message, in the order the text writes them, and tells the ones with no content', () => {
    const [message] = extract('@plural (n) { @other { <b>x</b> <i>{ n }<br /></i> } @one { <u>y</u> } }');

    expect(message.text).toBe('{n, plural, one {<1>y</1>} other {<2>x</2> <3>{n}<4/></3>}}');
    expect(message.placeholders).toEqual([
      { name: 'n', kind: 'interpolation', expression: 'n' },
      { name: '1', kind: 'element', tag: 'u', empty: false },
      { name: '2', kind: 'element', tag: 'b', empty: false },
      { name: '3', kind: 'element', tag: 'i', empty: false },
      { name: '4', kind: 'element', tag: 'br', empty: true }
    ]);
  });

  it('escapes the text of the branches, tidies their whitespace and writes an empty branch as nothing', () => {
    expect(texts('@plural (n) { @one { 1 \\ &lbrace;&rbrace; &lt;\n   x } @other { } @few {   } }')).toEqual(['{n, plural, one {1 \\\\ \\{\\} \\< x} few {} other {}}']);
    // A # is a character as any other
    expect(texts('@plural (n) { @other { # items } }')).toEqual(['{n, plural, other {# items}}']);
  });

  it('takes the meaning, the description and the id from the second parameter, and the digest of both and the text otherwise', () => {
    const template = '@plural (count, \'cart items|shown in the header@@cart.header\') { @other { x } }';
    const [named] = extract(template);
    const [meant] = extract('@plural (count, \'cart items|shown in the header\') { @other { x } }');
    const [described] = extract('@select (count, \'only a description\') { @other { x } }');
    const [bare] = extract('@select (count) { @other { x } }');

    expect(named).toMatchObject({ id: 'cart.header', explicitId: true, meaning: 'cart items', description: 'shown in the header', span: { start: template.indexOf('\''), end: template.indexOf('@@') + 'cart.header'.length + 3 } });
    expect(meant).toMatchObject({ id: digest('cart items\u241F{count, plural, other {x}}'), explicitId: false, meaning: 'cart items', description: 'shown in the header' });
    expect(described.id).toBe(digest('{count, select, other {x}}'));
    expect(described).toMatchObject({ description: 'only a description' });
    expect(described).not.toHaveProperty('meaning');
    expect(bare).toEqual(expect.objectContaining({ id: described.id, span: { start: 0, end: '@select (count'.length } }));
  });

  it('extracts the messages of the template in the order they are written, the elements marked and the blocks together', () => {
    expect(texts('<h1 i18n>Hello</h1>@plural (n) { @other { x } }<p i18n.title title="T">t</p>@select (s) { @other { y } }')).toEqual([
      'Hello', '{n, plural, other {x}}', 'T', '{s, select, other {y}}'
    ]);
  });

  it('extracts the messages of the blocks inside the elements, the blocks and the branches of the compiler', () => {
    expect(texts('<ul>@for (item of items; track item) { <li>@if (a) { @plural (item) { @other { x } } } @else { @select (b) { @other { y } } }</li> }</ul>')).toEqual([
      '{item, plural, other {x}}', '{b, select, other {y}}'
    ]);
  });

  it('extracts nothing of the nodes of another extension, whose content it still walks', () => {
    const holder = defineExtension({
      name: '@acme/hold',
      apiVersion: EXTENSION_API_VERSION,
      lexer: { blocks: [{ keyword: 'hold', branches: [{ keyword: 'rest' }] }] },
      typeCheck: { hold: () => [] },
      clientGenerator: { hold: async () => undefined }
    });
    const both = createRegistry([i18nExtension, holder]);

    expect(extractMessages(parseTemplate('@hold (a) { x } @rest { y }', both), both)).toEqual([]);
    expect(extractMessages(parseTemplate('@hold (a) { <b i18n>x</b> } @rest { @plural (n) { @other { y } } }', both), both).map(({ text }) => text)).toEqual(['x', '{n, plural, other {y}}']);
  });

  it('makes the conflicts of the ids be found among the blocks too', () => {
    const messages = extract('@plural (n, \'@@shared\') { @other { x } }@select (n, \'@@shared\') { @other { x } }@plural (n, \'@@shared\') { @other { z } }');

    expect(findConflictingMessages(messages)).toEqual(['shared']);
  });
});

describe('findConflictingMessages', () => {
  const message = (id: string, text: string, meaning?: string): I18nMessage => ({ id, kind: 'text', text, ...(meaning !== undefined && { meaning }), explicitId: true, placeholders: [], span: { start: 0, end: 0 } });

  it('finds no conflict among messages of one text', () => {
    expect(findConflictingMessages([message('a', 'x'), message('b', 'y'), message('a', 'x')])).toEqual([]);
    expect(findConflictingMessages([])).toEqual([]);
  });

  it('finds an id given to different texts, once', () => {
    expect(findConflictingMessages([message('a', 'x'), message('b', 'x'), message('b', 'y'), message('a', 'z'), message('b', 'w')])).toEqual(['b', 'a']);
  });

  it('finds an id given to the same text of different meanings', () => {
    expect(findConflictingMessages([message('a', 'x', 'noun'), message('a', 'x', 'verb')])).toEqual(['a']);
    expect(findConflictingMessages([message('a', 'x', 'noun'), message('a', 'x')])).toEqual(['a']);
  });

  it('works on the messages of a template', () => {
    expect(findConflictingMessages(extract('<a i18n="@@x">One</a><b i18n="@@x">One</b><i i18n="@@y">Two</i><u i18n="@@y">Three</u>'))).toEqual(['y']);
  });
});

describe('collectMessageSites', () => {
  it('gives each message with what holds it and the node of each of its placeholders, the ones of the template', () => {
    const ast = parseTemplate('<p i18n="@@p">Hi { user.name }, <a href="/x">{ user.name }</a><br /> <b>{ total() }</b></p>', registry);
    const [{ message, owner, nodes }] = collectMessageSites(ast, registry);
    const paragraph = ast[0] as ElementNode;

    expect(message.text).toBe('Hi {user_name}, <1>{user_name}</1><2/> <3>{total}</3>');
    expect(owner).toBe(paragraph);
    expect([...nodes.keys()]).toEqual(['user_name', '1', '2', '3', 'total']);
    // The first interpolation naming the placeholder stands for it
    expect(nodes.get('user_name')).toBe(paragraph.children[1]);
    expect(nodes.get('1')).toBe(paragraph.children[3]);
    expect(nodes.get('2')).toBe(paragraph.children[4]);
  });

  it('gives an attribute its element and no placeholder', () => {
    const [{ message, owner, nodes }] = collectMessageSites(parseTemplate('<a i18n.title="@@t" title="Close">x</a>', registry), registry);

    expect(message).toMatchObject({ kind: 'attribute', attribute: 'title', text: 'Close' });
    expect(owner).toMatchObject({ tagName: 'a' });
    expect(nodes.size).toBe(0);
  });

  it('gives a block its node, and the selector an interpolation of its own, which a branch need not write', () => {
    const ast = parseTemplate('@plural (cart.count, \'@@c\') { @one { One } @other { { cart.count } items <b>x</b> } }', registry);
    const [{ message, owner, nodes }] = collectMessageSites(ast, registry);
    const block = ast[0] as ExtensionNode;

    expect(owner).toBe(block);
    expect(message.text).toBe('{cart_count, plural, one {One} other {{cart_count} items <1>x</1>}}');
    expect(nodes.get('cart_count')).toMatchObject({ type: ASTNodeType.Interpolation, expression: block.parameters[0].expression, span: block.parameters[0].span });
    expect(nodes.get('1')).toMatchObject({ type: ASTNodeType.Element, tagName: 'b' });
  });
});

describe('findMarkedAttribute', () => {
  it('finds the static attribute a marker names, whatever the case of its letters and the attr. prefix', () => {
    const [element] = parseTemplate('<a i18n.Title="@@t" attr.TITLE="Close">x</a>', registry) as ElementNode[];

    expect(findMarkedAttribute(element, 'Title')).toMatchObject({ name: 'attr.TITLE', attribute: 'TITLE', value: 'Close' });
  });
});
