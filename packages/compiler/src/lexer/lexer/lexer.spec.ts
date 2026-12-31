import { describe, expect, it } from 'vitest';
import { createRegistry } from '../../extension/utils/create-registry/create-registry.utils';
import { TemplateError } from '../../models/template-error/template-error.model';
import { fakeExtension } from '../../testing/fake-extension/fake-extension.constant';
import type { Span } from '../../types/span.type';
import { LexerState } from '../types/lexer-state.enum';
import { TokenType } from '../types/token-type.enum';
import { Lexer } from './lexer';

/**
 * A token as the tests read it: the fields some tokens don't carry are optional.
 */
type ReadToken = { type: TokenType, parts?: readonly (string | undefined)[], span?: Span };

describe('Lexer', () => {
  it.each([
    ['a "<" followed by a space and a word', 'a < b', 2],
    ['a "<" ending a text', 'a <', 2],
    ['a "<" alone', '<', 0],
    ['a "<" ending the content of an element', '<p>a <', 5],
    ['an opening tag cut at its name', '<p>x</p><div', 8],
    ['an interpolation never closed', '<p>x</p>{ a', 8],
    ['an interpolation opened at the end', '<p>x</p>{ a }{', 13],
    ['the cast of an interpolation never closed', '<p>x</p>{ a as string', 11],
    ['the cast of an interpolation never closed, before other content', '{ a as string\n<p>text</p>', 3],
    ['the cast of a bound value never closed', '<p title="{ a as string', 13],
    ['the cast of a parameter of an event never closed', '<p (click)="go($event as MouseEvent', 21],
    ['a closing tag never closed', '<p>x</p></p', 8],
    ['an @import list never closed', "@import { Foo from './foo';\n<p>text</p>", 8],
    ['a lazy @import list never closed', '<p>x</p>@import lazy { Foo', 16],
    ['an @import cut after its list', '@import { Foo }', 15],
    ['an @import cut after its list and a space', '@import { Foo } ', 15],
    ['an @import cut after its from', '@import { Foo } from', 15],
    ['an @import cut before the quote of its path', '@import { Foo } from ', 15],
    ['an @import cut after the quote of its path', '@import { Foo } from \'', 15],
    ['the path of an @import never closed', '@import { Foo } from \'./foo', 15],
    ['the path of an @import never closed, written with double quotes', '@import { Foo } from "./foo', 15],
    ['the path of a lazy @import never closed', '@import lazy { Foo } from \'./foo', 20],
    ['the path of a second @import never closed', '@import { Foo } from \'./foo\';\n@import { Bar } from \'./bar', 45]
  ])('throws for the end of the template inside %s, instead of dropping it', (_description, template, start) => {
    expect(() => new Lexer(template).tokenize()).toThrow(expect.objectContaining({ detail: 'Unexpected end of the template: a tag, an interpolation or an @import is not closed', span: { start, end: template.length } }));
  });

  it.each(['<p>x</p>', 'text', '<p>{ a }</p>', '@render row()', '@if (a) { x }', '@let x = 1;', '@import { A } from \'./a\'', '<br />'])('tokenizes "%s", ending outside of any construct', template => {
    expect(() => new Lexer(template).tokenize()).not.toThrow();
  });

  it('ends in the path of an @import cut before its end while tolerant, its names read', () => {
    const { tokens, state, error } = new Lexer('@import { Foo, Bar } from \'./fo').tokenizeTolerant();

    expect(error).toBeUndefined();
    expect(state).toBe(LexerState.IMPORT_PATH);
    expect(tokens.map(({ type }) => type)).toEqual([TokenType.IMPORT, TokenType.IMPORT]);
  });

  it('keeps reading the tokens of a template ending inside a construct while tolerant', () => {
    const { tokens, error } = new Lexer('<p>x</p>{ a').tokenizeTolerant();

    expect(error).toBeUndefined();
    expect(tokens.map(({ type }) => type)).toEqual([TokenType.TAG_OPEN_NAME, TokenType.TAG_OPEN_END, TokenType.TEXT, TokenType.TAG_CLOSE_NAME]);
  });

  it.each([
    ['<div @if\t(a) { class="x" } @else\n{ class="y" }></div>'],
    ['<div @if\r\n(a) { class="x" } @else if\n(b) { class="y" } @else\r{ class="y" }></div>'],
    ['<div @switch\n(a) { @case\t(1) { class="x" } @default\n{ class="y" } }></div>'],
    ['<div @switch (a) { @case (1) { class="x" } @default\nnever; }></div>'],
    ['<div @@tip(@if\n(a) { text="x" } @else\t{ text="y" })></div>']
  ])('reads the keyword of a conditional binding followed by a tab or a line break as one followed by a space: %s', template => {
    const read = (text: string) => new Lexer(text).tokenize().map(({ type, ...token }) => ({ type, parts: 'parts' in token ? token.parts : [] }));

    expect(read(template)).toEqual(read(template.replace(/[\t\r\n]+/g, ' ')));
  });

  it.each([
    ['a keyword cut at its @', 'text @', { start: 5, end: 6 }],
    ['an @ alone', '@', { start: 0, end: 1 }],
    ['an @import cut before its list', '@import x', { start: 8, end: 9 }],
    ['an @ ending the content after an element', '<p>{ a }</p>@', { start: 12, end: 13 }],
    ['an @ ending the bindings of a tag', '<p @', { start: 2, end: 4 }],
    ['a keyword that is none, before other content', 'text @x y', { start: 5, end: 7 }]
  ])('locates the error of %s inside the template, never past its end', (_description, template, span) => {
    const error = new Lexer(template).tokenizeTolerant().error;

    expect(error?.span).toEqual(span);
    expect(error!.span!.end).toBeLessThanOrEqual(template.length);
  });

  it('ends in the cast of a template ending inside one while tolerant, the expression it casts read', () => {
    const { tokens, state, error } = new Lexer('<p>x</p>{ a as str').tokenizeTolerant();

    expect(error).toBeUndefined();
    expect(state).toBe(LexerState.CAST);
    expect(tokens.at(-1)).toMatchObject({ type: TokenType.INTERPOLATION_EXPRESSION, parts: ['a'] });
  });

  it.each([
    ['text after it', '<p title="{ name } b"></p>'],
    ['a second expression', '<p title="{ a }{ b }"></p>'],
    ['text after a cast', '<p title="{ name as string } b"></p>'],
    ['text after it in a conditional binding', '<p @if (a) { title="{ name } b" }></p>']
  ])('rejects a bound value holding %s, suggesting a template literal', (_description, template) => {
    expect(() => new Lexer(template).tokenize()).toThrow(expect.objectContaining({
      detail: 'The value of an attribute bound with { } is one expression, closed by \'"\' right after its \'}\': to join text and values, bind a template literal, e.g. title="{ `Hello ${name}` }"'
    }));
  });

  it('keeps as text the braces of a static value, which does not start with one', () => {
    expect(new Lexer('<p title="a { b }"></p>').tokenize()).toContainEqual(expect.objectContaining({ type: TokenType.ATTRIBUTE_VALUE, parts: ['a { b }'] }));
  });

  describe('a byte order mark starting the template', () => {
    it('is no content: the tokens are the ones of the template without it, their spans counting it', () => {
      const tokens: ReadToken[] = new Lexer('\uFEFF<p>a</p>').tokenize();

      expect(tokens.map(({ type, parts, span }) => [type, parts, span])).toEqual([
        [TokenType.TAG_OPEN_NAME, ['p'], { start: 1, end: 3 }],
        [TokenType.TAG_OPEN_END, [], { start: 3, end: 4 }],
        [TokenType.TEXT, ['a'], { start: 4, end: 5 }],
        [TokenType.TAG_CLOSE_NAME, ['p'], { start: 5, end: 9 }]
      ]);
    });

    it('is left out of the text it is followed by', () => {
      expect(new Lexer('\uFEFFHello').tokenize()).toEqual([{ type: TokenType.TEXT, parts: ['Hello'], span: { start: 1, end: 6 } }]);
    });

    it('lets the template start with its @import statements', () => {
      const tokens: ReadToken[] = new Lexer('\uFEFF@import { Foo } from \'./foo\';\n<p>a</p>').tokenize();
      expect(tokens.slice(0, 2).map(({ type, parts }) => [type, parts])).toEqual([[TokenType.IMPORT, ['Foo']], [TokenType.IMPORT_PATH, ['./foo']]]);
    });

    it('gives no token alone', () => {
      expect(new Lexer('\uFEFF').tokenize()).toEqual([]);
    });

    it('is content anywhere else, a zero width no-break space the browser renders', () => {
      expect(new Lexer('<p>\uFEFF</p>').tokenize()).toContainEqual(expect.objectContaining({ type: TokenType.TEXT, parts: ['\uFEFF'] }));
      expect(new Lexer('\uFEFF\uFEFF<p></p>').tokenize()[0]).toEqual({ type: TokenType.TEXT, parts: ['\uFEFF'], span: { start: 1, end: 2 } });
    });

    it('is not counted as a column by the position of an error', () => {
      expect(() => new Lexer('\uFEFF<input type=text>').tokenize()).toThrow('[Lexer] [Ln 1, Col 13] - ');
    });
  });

  it('keeps the text made of a no-break space, which is content, and drops the whitespace laying out the template', () => {
    const tokens: ReadToken[] = new Lexer('<tr>\n  <td>\u00A0</td>\n</tr>').tokenize();
    expect(tokens.filter(({ type }) => type === TokenType.TEXT).map(({ parts }) => parts)).toEqual([['\u00A0']]);
  });

  it('tokenizes a simple element with text content', () => {
    const tokens: ReadToken[] = new Lexer('<div>Hello</div>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.TAG_OPEN_END,
      TokenType.TEXT,
      TokenType.TAG_CLOSE_NAME
    ]);
    expect(tokens.every(t => t.span)).toBe(true);
  });

  it('tokenizes a large template in linear time, the states reading the tokens without copying them', () => {
    // A copy of the tokens per transition took more than ten seconds for these 360 KB, now a few tens of milliseconds
    const row = '<tr class="row" (click)="select(item)"><td>{ item.id }</td>@if (item.done) { <b>done</b> } @else { <i>todo</i> }</tr>\n';
    const start = process.cpuUsage();
    const tokens = new Lexer(`<table>${row.repeat(3000)}</table>`).tokenize();

    expect(tokens).toHaveLength(3000 * 27 + 3);
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(2000);
  });

  it('tokenizes an element ref, and the declaration of a template with its parameters', () => {
    const tokens: ReadToken[] = new Lexer('<input #name type="text" />\n<template row(item: Item)></template>').tokenize();
    expect(tokens.map(({ type, parts }) => [type, parts])).toEqual([
      [TokenType.TAG_OPEN_NAME, ['input']],
      [TokenType.ELEMENT_REF, ['name']],
      [TokenType.ATTRIBUTE, ['type']],
      [TokenType.ATTRIBUTE_VALUE, ['text']],
      [TokenType.TAG_SELF_CLOSE, []],
      [TokenType.TAG_OPEN_NAME, ['template']],
      [TokenType.TEMPLATE_DECLARATION, ['row', 'item: Item']],
      [TokenType.TAG_OPEN_END, []],
      [TokenType.TAG_CLOSE_NAME, ['template']]
    ]);
  });

  it('gives the text ending a block and the } closing it each its own span', () => {
    const template = '@if (a) { some text }\n@else {  }';
    const tokens = new Lexer(template).tokenize() as ReadToken[];
    const spans = tokens.filter(({ type }) => type === TokenType.TEXT || type === TokenType.BLOCK_CLOSE).map(({ type, span }) => [type, template.slice(span!.start, span!.end)]);

    expect(spans).toEqual([[TokenType.TEXT, ' some text '], [TokenType.BLOCK_CLOSE, '}'], [TokenType.BLOCK_CLOSE, '}']]);
  });

  it('tokenizes the render of a template, the keyword spanning from the @ and the call from the name to the closing parenthesis', () => {
    const template = '<ul>@render row(item, \')\')</ul>';
    const tokens: ReadToken[] = new Lexer(template).tokenize();
    expect(tokens.map(({ type, parts, span }) => [type, parts, template.slice(span?.start, span?.end)])).toEqual([
      [TokenType.TAG_OPEN_NAME, ['ul'], '<ul'],
      [TokenType.TAG_OPEN_END, [], '>'],
      [TokenType.RENDER, undefined, '@render '],
      [TokenType.RENDER_CALL, ['row', 'item, \')\''], 'row(item, \')\')'],
      [TokenType.TAG_CLOSE_NAME, ['ul'], '</ul>']
    ]);
  });

  it('tokenizes a condition holding a parenthesis in a string, then its block', () => {
    const tokens: ReadToken[] = new Lexer('@if (mark() === \')\') {x}').tokenize();
    expect(tokens.map(({ type, parts }) => [type, parts])).toEqual([
      [TokenType.IF, undefined],
      [TokenType.CONDITION, ['mark() === \')\'']],
      [TokenType.BLOCK_OPEN, undefined],
      [TokenType.TEXT, ['x']],
      [TokenType.BLOCK_CLOSE, undefined]
    ]);
  });

  it.each([
    ['the condition of a block', '@if (f(`a ${ `)` } b`)) {x}', TokenType.CONDITION, ['f(`a ${ `)` } b`)']],
    ['the arguments of a @render', '@render row(`a ${ `)` } b`, 1)', TokenType.RENDER_CALL, ['row', '`a ${ `)` } b`, 1']],
    ['the parameters of a template', '<template row(a = `a ${ `)` } b`)></template>', TokenType.TEMPLATE_DECLARATION, ['row', 'a = `a ${ `)` } b`']],
    ['the type arguments of a directive', '<p @@tip<`a${ `>` }`>(text="a")></p>', TokenType.DIRECTIVE, ['tip', '`a${ `>` }`']]
  ])('reads a template literal nested in a substitution of another one in %s', (_name, template, type, parts) => {
    const tokens: ReadToken[] = new Lexer(template).tokenize();
    expect(tokens.find(token => token.type === type)?.parts).toEqual(parts);
  });

  it('tokenizes an attribute and an event binding', () => {
    const tokens = new Lexer('<button class="a" (click)="onClick()"></button>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.EVENT,
      TokenType.EVENT_HANDLER,
      TokenType.TAG_OPEN_END,
      TokenType.TAG_CLOSE_NAME
    ]);
  });

  it('tokenizes the casts closing the interpolations and the parameters of the event handlers', () => {
    const template = '<p title="{ title() as string }" (click)="pick($event as MouseEvent, row() as Row)">{ value() as Map<string, number> } { x }</p>';
    const tokens: ReadToken[] = new Lexer(template).tokenize();
    const at = (text: string): Span => ({ start: template.indexOf(text), end: template.indexOf(text) + text.length });

    expect(tokens.map(({ type, parts }) => [type, parts])).toEqual([
      [TokenType.TAG_OPEN_NAME, ['p']],
      [TokenType.ATTRIBUTE, ['title']],
      [TokenType.INTERPOLATION_EXPRESSION, ['title()']],
      [TokenType.CAST, ['string']],
      [TokenType.EVENT, ['click']],
      [TokenType.EVENT_HANDLER, ['pick']],
      [TokenType.EVENT_PARAMETER, ['$event']],
      [TokenType.CAST, ['MouseEvent']],
      [TokenType.EVENT_PARAMETER, ['row()']],
      [TokenType.CAST, ['Row']],
      [TokenType.TAG_OPEN_END, []],
      [TokenType.INTERPOLATION_EXPRESSION, ['value()']],
      [TokenType.CAST, ['Map<string, number>']],
      [TokenType.TEXT, [' ']],
      [TokenType.INTERPOLATION_EXPRESSION, ['x']],
      [TokenType.TAG_CLOSE_NAME, ['p']]
    ]);
    // A cast spans from the whitespace before `as` to the end of the construct it closes
    expect(tokens[3].span).toEqual(at(' as string }"'));
    expect(tokens[7].span).toEqual(at(' as MouseEvent,'));
  });

  it('tokenizes directives with and without bindings', () => {
    const tokens = new Lexer('<div @@first @@second(display="{display()}" disabled (change)="onChange($event)") class="a"></div>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.DIRECTIVE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.DIRECTIVE,
      TokenType.ATTRIBUTE,
      TokenType.INTERPOLATION_EXPRESSION,
      TokenType.ATTRIBUTE,
      TokenType.EVENT,
      TokenType.EVENT_HANDLER,
      TokenType.EVENT_PARAMETER,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.TAG_OPEN_END,
      TokenType.TAG_CLOSE_NAME
    ]);
  });

  it('tokenizes structural directives with and without bindings, also inside a conditional binding', () => {
    const tokens = new Lexer('<div *first *second(role="{role()}" strict) @if (cond()) { *third(level="1") *fourth} class="a"></div>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.STRUCTURAL_DIRECTIVE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.STRUCTURAL_DIRECTIVE,
      TokenType.ATTRIBUTE,
      TokenType.INTERPOLATION_EXPRESSION,
      TokenType.ATTRIBUTE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.STRUCTURAL_DIRECTIVE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.STRUCTURAL_DIRECTIVE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.BLOCK_CLOSE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.TAG_OPEN_END,
      TokenType.TAG_CLOSE_NAME
    ]);
  });

  it('throws for an event or a conditional binding declared in a structural directive', () => {
    expect(() => new Lexer('<div *hasRole((change)="onChange()")></div>').tokenize()).toThrow('Structural directives cannot listen to events');
    expect(() => new Lexer('<div *hasRole(@if (cond()) { role="a" })></div>').tokenize()).toThrow('The properties of a structural directive cannot be bound conditionally');
  });

  it('tokenizes an if / else if / else conditional binding', () => {
    const tokens = new Lexer('<div @if (a()) { title="x" } @else if (b(1, 2)) { title="{y()}" (click)="onClick()" } @else { disabled} class="a"></div>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.BLOCK_CLOSE,
      TokenType.ELSE_IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.INTERPOLATION_EXPRESSION,
      TokenType.EVENT,
      TokenType.EVENT_HANDLER,
      TokenType.BLOCK_CLOSE,
      TokenType.ELSE,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.BLOCK_CLOSE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.TAG_OPEN_END,
      TokenType.TAG_CLOSE_NAME
    ]);
    expect(tokens.filter(t => t.type === TokenType.CONDITION).map(t => t.parts)).toEqual([['a()'], ['b(1, 2)']]);
  });

  it('tokenizes a switch conditional binding', () => {
    const tokens = new Lexer('<input @switch (mode()) { @case (\'a\') @case (\'b\') { title="x" } @default { title="y" } } />').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.SWITCH,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.CASE,
      TokenType.CONDITION,
      TokenType.CASE,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.BLOCK_CLOSE,
      TokenType.DEFAULT,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.BLOCK_CLOSE,
      TokenType.BLOCK_CLOSE,
      TokenType.TAG_SELF_CLOSE
    ]);
  });

  it('tokenizes a conditional binding nested in a block of another one', () => {
    const tokens = new Lexer('<div @if (outer()) { title="x" @if (inner()) { id="y" } lang="z" }></div>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.BLOCK_CLOSE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.BLOCK_CLOSE,
      TokenType.TAG_OPEN_END,
      TokenType.TAG_CLOSE_NAME
    ]);
  });

  it('tokenizes a directive declared inside a conditional binding', () => {
    const tokens = new Lexer('<div @if (cond()) { @@first @@second(display="block") @@third} class="a"></div>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.DIRECTIVE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.DIRECTIVE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.DIRECTIVE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.BLOCK_CLOSE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.TAG_OPEN_END,
      TokenType.TAG_CLOSE_NAME
    ]);
  });

  it('tokenizes a conditional binding declared inside a directive', () => {
    const tokens = new Lexer('<div @@myDirective(display="block" @if (cond()) { position="{position()}" disabled @if (inner()) { (change)="onChange()" } } label="x") class="a"></div>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.DIRECTIVE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.INTERPOLATION_EXPRESSION,
      TokenType.ATTRIBUTE,
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.EVENT,
      TokenType.EVENT_HANDLER,
      TokenType.BLOCK_CLOSE,
      TokenType.BLOCK_CLOSE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.DIRECTIVE_CLOSE,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.TAG_OPEN_END,
      TokenType.TAG_CLOSE_NAME
    ]);
  });

  it('tells the blocks of a conditional binding apart from the ones holding template content', () => {
    const tokens = new Lexer('@if (shown()) { <div @if (cond()) { title="x" }>text</div> }').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.TAG_OPEN_NAME,
      TokenType.IF,
      TokenType.CONDITION,
      TokenType.BLOCK_OPEN,
      TokenType.ATTRIBUTE,
      TokenType.ATTRIBUTE_VALUE,
      TokenType.BLOCK_CLOSE,
      TokenType.TAG_OPEN_END,
      TokenType.TEXT,
      TokenType.TAG_CLOSE_NAME,
      TokenType.BLOCK_CLOSE
    ]);
  });

  it('tokenizes an event sharing its name with a flow-control keyword as an event', () => {
    const tokens = new Lexer('<div (switch)="onSwitch()" (default)="onDefault()"></div>').tokenize();
    expect(tokens.map(t => t.type)).toEqual([
      TokenType.TAG_OPEN_NAME,
      TokenType.EVENT,
      TokenType.EVENT_HANDLER,
      TokenType.EVENT,
      TokenType.EVENT_HANDLER,
      TokenType.TAG_OPEN_END,
      TokenType.TAG_CLOSE_NAME
    ]);
  });

  it('throws for a directive declared inside another directive, even through a conditional binding', () => {
    expect(() => new Lexer('<div @@first(@@second)></div>').tokenize()).toThrow('Directives cannot be declared inside another directive');
    expect(() => new Lexer('<div @@first(@if (cond()) { @@second })></div>').tokenize()).toThrow('Directives cannot be declared inside another directive');
  });

  it('throws for a ) with nothing to close', () => {
    expect(() => new Lexer('<div class) id="a"></div>').tokenize()).toThrow('there is no directive to close');
    expect(() => new Lexer('<div @if (cond()) { title="x" )></div>').tokenize()).toThrow('there is no directive to close');
  });

  it('throws for a } with nothing to close', () => {
    expect(() => new Lexer('<div class} id="a"></div>').tokenize()).toThrow('there is no conditional binding to close');
    expect(() => new Lexer('<div @@myDirective(display="block" }></div>').tokenize()).toThrow('there is no conditional binding to close');
  });

  it('throws when the tag ends before a block of a conditional binding is closed', () => {
    expect(() => new Lexer('<div @if (cond()) { title="x"></div>').tokenize()).toThrow('Conditional binding blocks must be closed by \'}\'');
  });

  describe('context of the errors', () => {
    /**
     * The context the message of the error thrown by tokenizing a template shows, the part its carets mark between brackets.
     */
    function contextOf(template: string): string {
      try {
        new Lexer(template).tokenize();
      } catch (error) {
        const lines = (error as Error).message.split('\n').slice(1);
        const carets = lines.pop()!;
        const line = lines.pop()!;
        const [start, end] = [carets.indexOf('^'), carets.length];
        return [...lines, `${line.slice(0, start)}[${line.slice(start, end)}]${line.slice(end)}`].join('\n').slice(' ---> '.length);
      }

      throw new Error('The template was tokenized');
    }

    it('shows the start of the input when no line break or space far enough comes before the error', () => {
      expect(contextOf('<div @foo')).toBe('<div[ @]foo');
    });

    it('shows the end of the input when no line break or space far enough comes after the error', () => {
      expect(contextOf('<p>hello\n<div a=1 b=2 @@ x>')).toBe('<div [a=]1 b=2 @@ x>');
    });

    it('shows the whole word before the space ending the context, its last character included', () => {
      expect(contextOf('abcdefghijklmnopqrstuvwxyz <div class) id="a"></div> trailing words here and more')).toBe('abcdefghijklmnopqrstuvwxyz <div [class]) id="a"></div> trailing');
    });

    it('marks an error going on over several lines on its last one, a tab before it kept', () => {
      expect(contextOf('<p title="a"\tclass) id="b">')).toBe('<p title="a"\t[class]) id="b">');
      expect(contextOf('a</\r\nb<div ')).toBe('a</\r\n[b<div]');
    });

    it('shows neither the line breaks around the error nor the line past them', () => {
      expect(contextOf('@let 1\n2')).toBe('@let [1]');
      expect(contextOf('<p>@for \r\n)(')).toBe('[)](');
    });

    it('shows an error holding thousands of line breaks in linear time', () => {
      const start = process.cpuUsage();
      expect(() => new Lexer(`<p title="{ a${'\n'.repeat(80_000)}b } c"></p>`).tokenize()).toThrow('The value of an attribute');
      expect(process.cpuUsage(start).user / 1000).toBeLessThan(2000);
    });

    it('holds no escape sequence of the terminals, which a log or a page would show', () => {
      expect(() => new Lexer('<div @foo').tokenize()).toThrow(expect.objectContaining({ message: expect.not.stringContaining('\x1b') }));
    });

    it('stops at the line breaks around the error', () => {
      expect(contextOf('<p>\n<div class) id="a">\n</div>')).toBe('<div [class]) id="a">');
    });
  });

  describe('tags spanning multiple lines', () => {
    const describeTokens = (template: string) => new Lexer(template).tokenize().map(token => ({
      type: TokenType[token.type],
      parts: 'parts' in token ? token.parts : []
    }));

    // Joined by a space, the lines declare the tag on a single line
    const lines = [
      '<app-sidebar',
      'collapsed',
      'title="{title()}"',
      '(collapsedChange)="onCollapse($event, 1)"',
      '@@tooltip',
      '@@popover(',
      'text="a"',
      '(shown)="onShown()"',
      ')',
      '@if (dark()) {',
      'class="dark"',
      'hidden',
      '} @else if (dim()) {',
      '@@dim',
      '} @else {',
      'class="light"',
      '}',
      '@switch (kind()) {',
      '@case (1)',
      '@case (2) {',
      'id="a"',
      '}',
      '@default {',
      'id="b"',
      '}',
      '}',
      '/>'
    ];

    it.each([
      ['line feeds and spaces', '\n  '],
      ['carriage returns, line feeds and spaces', '\r\n    '],
      ['line feeds and tabs', '\n\t'],
      ['carriage returns, line feeds and tabs', '\r\n\t\t'],
      ['tabs only', '\t'],
      ['blank lines', '\n\n \t\r\n']
    ])('tokenizes a tag whose bindings are separated by %s exactly like the same tag on a single line', (_description, separator) => {
      const tokens = describeTokens(lines.join(separator));

      expect(tokens).toEqual(describeTokens(lines.join(' ')));
      expect(tokens.flatMap(token => token.parts).filter(part => /[\t\r\n]/.test(part ?? ''))).toEqual([]);
    });

    it('does not include the line breaks between the bindings in the span of their tokens', () => {
      const template = '<div\r\n\tclass="a"\r\n\t(click)="f()"\r\n>\r\n</div>';
      const tokens = new Lexer(template).tokenize();

      expect(tokens.map(token => 'span' in token && template.slice(token.span.start, token.span.end))).toEqual(['<div', 'class="', 'a"', '(click)="', 'f()"', '>', '</div>']);
    });

    it('keeps the line breaks declared inside an attribute value', () => {
      const tokens = new Lexer('<div\n  class="a\n  b"\n></div>').tokenize();

      expect(tokens.find(token => token.type === TokenType.ATTRIBUTE_VALUE)).toMatchObject({ parts: ['a\n  b'] });
    });

    it.each([
      ['an event name', '<div (click\n)="f()"></div>', 'No spaces are allowed in event name'],
      ['an event handler name', '<div (click)="f\n()"></div>', 'No spaces are allowed in event handler name'],
      ['a closing tag name', '<div></div\n>', 'Tag close name cannot contain spaces'],
      ['a directive selector and its bindings', '<div @@myDirective\n(display="block")></div>', 'directive bindings must immediately follow the selector, without spaces']
    ])('rejects a line break following %s exactly like a space', (_description, template, error) => {
      expect(() => new Lexer(template).tokenize()).toThrow(error);
      expect(() => new Lexer(template.replace('\n', ' ')).tokenize()).toThrow(error);
    });
  });

  it('skips the comments of the text, keeping as written the ones in an attribute value, an expression and an import path', () => {
    const template = '@import { A } from \'./<!--a-->\';\n<p title="a<!-- x -->b" alt="<!--c-->"><!-- skipped -->{ "<!-- y -->" + x() }</p>{ \'<!--\' }';
    const tokens: ReadToken[] = new Lexer(template).tokenize();

    expect(tokens.filter(({ type }) => type !== TokenType.TEXT).map(({ type, parts }) => [type, parts])).toEqual([
      [TokenType.IMPORT, ['A']],
      [TokenType.IMPORT_PATH, ['./<!--a-->']],
      [TokenType.TAG_OPEN_NAME, ['p']],
      [TokenType.ATTRIBUTE, ['title']],
      [TokenType.ATTRIBUTE_VALUE, ['a<!-- x -->b']],
      [TokenType.ATTRIBUTE, ['alt']],
      [TokenType.ATTRIBUTE_VALUE, ['<!--c-->']],
      [TokenType.TAG_OPEN_END, []],
      [TokenType.INTERPOLATION_EXPRESSION, ['"<!-- y -->" + x()']],
      [TokenType.TAG_CLOSE_NAME, ['p']],
      [TokenType.INTERPOLATION_EXPRESSION, ['\'<!--\'']]
    ]);
  });

  it('rejects an unclosed comment instead of dropping the rest of the template', () => {
    expect(() => new Lexer('<p>a</p>\n<!-- note\n<p>b</p>').tokenize()).toThrow('Comment never closed: \'<!--\' without \'-->\'');
  });

  it.each([
    ['a character the state peeks', '<input type=text>', '[Ln 1, Col 13]'],
    ['a character on another line', '<p>\n  <input type=text>', '[Ln 2, Col 15]'],
    ['the first character a state reads', '<p @foo>x</p>', '[Ln 1, Col 4]']
  ])('reports the position of %s, where the state stopped', (_name, template, position) => {
    expect(() => new Lexer(template).tokenize()).toThrow(`[Lexer] ${position} - `);
  });

  it('formats a thrown Error with position and source context', () => {
    let caught: unknown;
    try {
      new Lexer('<div =\"x\">').tokenize();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(TemplateError);
    expect(`${caught}`).toContain('[Lexer]');
    expect(`${caught}`).toContain('Attribute cannot start with \'=\'');
  });

  it('reports the span of the template consumed by the failing state and the description of the error', () => {
    let caught: TemplateError | undefined;
    try {
      new Lexer('<p>a</p><button (click)="onClick foo()"></button>').tokenize();
    } catch (err) {
      caught = err as TemplateError;
    }

    expect(caught!.detail).toBe('No spaces are allowed in event handler name');
    expect(caught!.span).toEqual({ start: 25, end: 32 });
  });

  it('formats a thrown string error consumed after several characters', () => {
    let caught: unknown;
    try {
      new Lexer('<button (click)="onClick foo()"></button>').tokenize();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(TemplateError);
    expect(`${caught}`).toContain('No spaces are allowed in event handler name');
  });

  it('stops the backward neighbourhood scan at a line break', () => {
    let caught: unknown;
    try {
      new Lexer('<div>\n<button (click)="onClick foo()"></button>').tokenize();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(TemplateError);
    expect(`${caught}`).toContain('No spaces are allowed in event handler name');
  });

  it('formats an error near the very start of the template', () => {
    let caught: unknown;
    try {
      new Lexer('< >').tokenize();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(TemplateError);
    expect(`${caught}`).toContain('Tag name cannot be empty');
  });

  it('stops the forward neighbourhood scan at a line break', () => {
    let caught: unknown;
    try {
      new Lexer('<button (click)="onClick foo()"></button>\nmore text after the error').tokenize();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(TemplateError);
    expect(`${caught}`).toContain('[Lexer]');
  });
});

describe('Lexer: the elements whose whitespace is content', () => {
  const texts = (template: string): string[] => new Lexer(template).tokenize().filter(token => token.type === TokenType.TEXT).map(({ parts }) => parts[0]);

  it.each([
    ['of a <pre>, whatever holds it', '<pre>\n<b></b>\n  <i></i>{ a }\n@if (b) {\n  <u></u>\n} @else {\n}\n</pre>', ['\n  ', '\n', '\n  ', '\n', '\n', '\n']],
    ['of a <PRE>', '<PRE><b></b>\n</PRE>', ['\n']],
    ['of a <listing>, an <xmp> and a <textarea>', '<listing>{ a }\n</listing>\n<xmp>\n</xmp>\n<textarea>\n </textarea>', ['\n', '\n', ' ']],
    ['of the elements inside it', '<pre><code>\n<b></b>\n</code></pre>', ['\n', '\n']],
    ['after an element of its kind closed or self-closed inside it', '<pre><textarea></textarea>\n<textarea />\n</pre>', ['\n', '\n']]
  ])('keeps the whitespace %s', (_name, template, expected) => {
    expect(texts(template)).toEqual(expected);
  });

  it.each([
    ['its closing tag', '<pre></pre>\n<b></b>\n'],
    ['a self-closed one', '<textarea />\n<b></b>\n'],
    ['a closing tag that closes none, which the parser rejects', '</pre>\n<pre></pre>\n<b></b>']
  ])('drops the whitespace laying out the template after %s', (_name, template) => {
    expect(texts(template)).toEqual([]);
  });
});

describe('Lexer: the content of an element the parser of HTML does not parse', () => {
  const read = (template: string) => (new Lexer(template).tokenize() as ReadToken[]).map(({ type, parts, span }) => [type, parts?.join('|') ?? '', span!.start, span!.end]);

  it('reads the content of a <style> as one text, then its end tag and what follows it', () => {
    expect(read('<style>@media (max-width: 1px) { a { } }</style><p>{ b }</p>')).toEqual([
      [TokenType.TAG_OPEN_NAME, 'style', 0, 6],
      [TokenType.TAG_OPEN_END, '', 6, 7],
      [TokenType.TEXT, '@media (max-width: 1px) { a { } }', 7, 40],
      [TokenType.TAG_CLOSE_NAME, 'style', 40, 48],
      [TokenType.TAG_OPEN_NAME, 'p', 48, 50],
      [TokenType.TAG_OPEN_END, '', 50, 51],
      [TokenType.INTERPOLATION_EXPRESSION, 'b', 53, 56],
      [TokenType.TAG_CLOSE_NAME, 'p', 56, 60]
    ]);
  });

  it('reads the content of a <script> as one text, a comment and a tag included', () => {
    expect(read('<script title="{ a }">if (a < b) { /* <!-- */ c = "</p>" }</script>')).toEqual([
      [TokenType.TAG_OPEN_NAME, 'script', 0, 7],
      [TokenType.ATTRIBUTE, 'title', 8, 15],
      [TokenType.INTERPOLATION_EXPRESSION, 'a', 17, 21],
      [TokenType.TAG_OPEN_END, '', 21, 22],
      [TokenType.TEXT, 'if (a < b) { /* <!-- */ c = "</p>" }', 22, 58],
      [TokenType.TAG_CLOSE_NAME, 'script', 58, 67]
    ]);
  });

  it('reads the content of an element never closed up to the end of the template', () => {
    expect(read('<div><script>a {</div>').at(-1)).toEqual([TokenType.TEXT, 'a {</div>', 13, 22]);
    expect(read('<plaintext>a @b {</plaintext>').at(-1)).toEqual([TokenType.TEXT, 'a @b {</plaintext>', 11, 29]);
    expect(read('<script>').at(-1)).toEqual([TokenType.TAG_OPEN_END, '', 7, 8]);
    expect(read('<script> \n').at(-1)).toEqual([TokenType.TAG_OPEN_END, '', 7, 8]);
  });

  it('emits no text for an empty or a blank content', () => {
    expect(read('<style></style>').map(([type]) => type)).toEqual([TokenType.TAG_OPEN_NAME, TokenType.TAG_OPEN_END, TokenType.TAG_CLOSE_NAME]);
    expect(read('<style>\n</style>').map(([type]) => type)).toEqual([TokenType.TAG_OPEN_NAME, TokenType.TAG_OPEN_END, TokenType.TAG_CLOSE_NAME]);
  });

  it('reads the content of a self-closed <style /> and of the other elements as a content of the template', () => {
    expect(read('<style />@if (a) { }').map(([type]) => type)).toEqual([TokenType.TAG_OPEN_NAME, TokenType.TAG_SELF_CLOSE, TokenType.IF, TokenType.CONDITION, TokenType.BLOCK_OPEN, TokenType.BLOCK_CLOSE]);
    expect(read('<xmp>{ a }</xmp>').map(([type]) => type)).toEqual([TokenType.TAG_OPEN_NAME, TokenType.TAG_OPEN_END, TokenType.INTERPOLATION_EXPRESSION, TokenType.TAG_CLOSE_NAME]);
  });
});

describe('Lexer.tokenizeTolerant', () => {
  it('returns the tokens and the state the lexer ended in, without an error, when the input can be tokenized', () => {
    const result = new Lexer('<p>text</p>').tokenizeTolerant();

    expect(result.tokens.map(({ type }) => type)).toEqual([TokenType.TAG_OPEN_NAME, TokenType.TAG_OPEN_END, TokenType.TEXT, TokenType.TAG_CLOSE_NAME]);
    expect(result.state).toBe(LexerState.TEXT);
    expect(result).not.toHaveProperty('error');
  });

  it('returns the tokens emitted before the error, the state failing and the error, instead of throwing it', () => {
    const result = new Lexer('<p>text</p>\n<button (click)="onClick foo()"></button>').tokenizeTolerant();

    expect(result.tokens.map(({ type }) => type)).toEqual([TokenType.TAG_OPEN_NAME, TokenType.TAG_OPEN_END, TokenType.TEXT, TokenType.TAG_CLOSE_NAME, TokenType.TAG_OPEN_NAME, TokenType.EVENT]);
    expect(result.state).toBe(LexerState.EVENT_HANDLER);
    expect(result.error).toBeInstanceOf(TemplateError);
    expect(result.error?.detail).toBe('No spaces are allowed in event handler name');
  });

  it('stops at the last token to lex', () => {
    const result = new Lexer('<p>text</p><b>more</b>').tokenizeTolerant(token => token.type === TokenType.TAG_CLOSE_NAME);

    expect(result.tokens.map(({ type }) => type)).toEqual([TokenType.TAG_OPEN_NAME, TokenType.TAG_OPEN_END, TokenType.TEXT, TokenType.TAG_CLOSE_NAME]);
  });
});

describe('Lexer with extensions', () => {
  const own = (state: string) => createRegistry([{
    name: 'x',
    apiVersion: 1,
    lexer: { blocks: [{ keyword: 'own', state: 'own' }], states: { own: () => ({ state: state as never }) } },
    parser: { own: () => ({}) as never },
    typeCheck: { own: () => [] },
    clientGenerator: { own: async () => undefined }
  }]);

  it('reads the states of the extensions besides its own, by their qualified name', () => {
    const registry = createRegistry([fakeExtension]);

    expect(new Lexer('@bang 2;a', registry).tokenize().map(({ type }) => TokenType[type])).toEqual(['EXTENSION', 'EXTENSION', 'TEXT']);
  });

  it('rejects a state nothing declares, whether an extension names it or not, saying how the extensions name theirs', () => {
    const message = 'Unknown lexer state "nope": a lexer state of an extension is named as the qualified name of the state, e.g. state: \'@acme/fake:count\'';

    expect(() => new Lexer('@own ', own('nope')).tokenize()).toThrow(message);
  });

  it('does not give the states of the extensions to a lexer without them', () => {
    expect(() => new Lexer('@bang 2;a').tokenize()).toThrow('Unknown flow-control keyword');
  });

  it('keeps reading the template after a keyword of an extension that reads its own state', () => {
    expect(new Lexer('@own ', own(LexerState.TEXT)).tokenize().map(({ type }) => TokenType[type])).toEqual(['EXTENSION']);
  });
});
