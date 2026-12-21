import { parseTemplate } from '@xaendar/compiler';
import { createRegistry } from '@xaendar/compiler/extension';
import { fakeExtension } from '@xaendar/compiler/testing';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../../constants/i18n-extension.constant';
import type { I18nMessage } from '../../types/i18n-message.type';
import { digest } from '../digest/digest.utils';
import { extractMessages, findConflictingMessages } from './message-extraction.utils';

const registry = createRegistry([i18nExtension]);
const extract = (template: string) => extractMessages(parseTemplate(template, registry));
const texts = (template: string) => extract(template).map(({ text }) => text);

describe('extractMessages', () => {
  it('extracts nothing from a template with no marker', () => {
    expect(extract('<h1>Hello</h1> @if (a()) { <p title="x">b</p> }')).toEqual([]);
  });

  it('walks the blocks of the other extensions as their registry says', () => {
    const template = '@shout (name) { <h1 i18n>Hello</h1> } @other { <p i18n.title title="Bye">x</p> }';
    const both = createRegistry([i18nExtension, fakeExtension]);
    const hiding = createRegistry([i18nExtension, { ...fakeExtension, walk: { shout: () => ({ expressions: [], scopes: [] }) } }]);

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
