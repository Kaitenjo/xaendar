import { describe, expect, it } from 'vitest';
import { Lexer } from '../../lexer/lexer/lexer';
import { TokenType } from '../../lexer/types/token-type.enum';
import { Token } from '../../lexer/types/token.type';
import { TemplateError } from '../../models/template-error/template-error.model';
import { ASTNodeType } from '../types/node.enum';
import { Parser } from './parser';
import { createRegistry } from '../../extension/utils/create-registry/create-registry.utils';
import { LexerState } from '../../lexer/types/lexer-state.enum';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse();

describe('Parser', () => {
  it('nests 512 nodes, and throws on the one nested deeper, as the parser of HTML stops nesting elements', () => {
    expect(() => parse(`${'<div>'.repeat(511)}x${'</div>'.repeat(511)}`)).not.toThrow();

    const template = `${'<div>'.repeat(513)}x${'</div>'.repeat(513)}`;
    let error: TemplateError | undefined;
    try {
      parse(template);
    } catch (thrown) {
      error = thrown as TemplateError;
    }

    expect(error?.message).toContain('[Ln 1, Col 2561] - The template nests more than 512 elements, blocks and bindings into one another: move part of it into a component or a template');
  });

  it.each([
    ['in an element', (count: number) => `<p ${'@if (a) { '.repeat(count)}title="x"${' }'.repeat(count)}></p>`, 511],
    ['in an element nested into others', (count: number) => `${'<div>'.repeat(100)}<p ${'@switch (a) { @default { '.repeat(count)}title="x"${' } }'.repeat(count)}></p>${'</div>'.repeat(100)}`, 411]
  ])('counts the conditional bindings nested into one another %s among the nodes, on the binding nested deeper', (_description, nest, most) => {
    expect(() => parse(nest(most))).not.toThrow();

    const template = nest(most + 1);
    const keyword = template.includes('@if') ? '@if' : '@switch';
    let start = -1;
    for (let i = 0; i <= most; i++) {
      start = template.indexOf(keyword, start + 1);
    }

    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: 'The template nests more than 512 elements, blocks and bindings into one another: move part of it into a component or a template',
      span: expect.objectContaining({ start })
    }));
  });

  it('counts each branch of an @if, nested into the one before it, so that a chain of thousands stops at the depth', () => {
    const chain = (count: number): string => `@if (a) { x }${' @else if (b) { y }'.repeat(count)} @else { z }`;
    expect(() => parse(chain(509))).not.toThrow();

    // The content of the 511th branch, nested into the @if and the branches before it, is nested deeper than 512
    const start = '@if (a) { x }'.length + 510 * ' @else if (b) { y }'.length + ' @else if (b) {'.length;
    expect(() => parse(chain(3000))).toThrow(expect.objectContaining({
      detail: 'The template nests more than 512 elements, blocks and bindings into one another: move part of it into a component or a template',
      span: expect.objectContaining({ start })
    }));
  });

  it.each([
    ['an interpolation', `<p>{ ${'a + '.repeat(1500)}a }</p>`],
    ['an event handler', `<p (click)="f(${'('.repeat(20000)}a${')'.repeat(20000)})"></p>`],
    ['a @let', `@let v = a${'.b'.repeat(3000)};`]
  ])('rejects an expression of %s nested too deeply to be compiled, which exhausted the stack', (_description, template) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: 'The expression nests more than 256 operations, calls, accesses or groups into one another: split it with @let, or move it into a member of the component'
    }));
  });

  it.each([
    ['a missing argument of @render', '@render row(, item)', 'misses an expression'],
    ['an empty condition of @if', '@if () { x }', 'Expected an expression'],
    ['a missing argument of an event handler', '<button (click)="a(, 1)"></button>', 'Expected an expression'],
    ['an empty interpolation of a property', '<p title="{}"></p>', 'Expected an expression']
  ])('rejects %s, which would be written as nothing', (_description, template, detail) => {
    expect(() => parse(template)).toThrow(detail);
  });

  it.each([
    ['an @if in a <textarea>', '<textarea>@if (a) { x }</textarea>', '@if (a) { x }'],
    ['a @for in a <title>', '<title>@for (item of items; track item) { { item } }</title>', '@for (item of items; track item) { { item } }'],
    ['a @switch in an <xmp>', '<xmp>@switch (a) { @case (1) { x } }</xmp>', '@switch (a) { @case (1) { x } }'],
    ['a @render in a <textarea>', '<textarea>@render row()</textarea>', '@render row()'],
    ['an element with a structural directive in a <textarea>', '<textarea><span *shown>x</span></textarea>', '<span *shown>x</span>'],
    ['a block in a <noscript>', '<noscript>@defer { x }</noscript>', '@defer { x }'],
    ['an @await in a <title>', '<title>@await (page) { { page().title } }</title>', '@await (page) { { page().title } }'],
    ['an @if in a <textarea> of an SVG <title>, whose children the parser of the browser reads as HTML', '<svg><title><textarea>@if (a) { x }</textarea></title></svg>', '@if (a) { x }'],
    ['an @if in an <xmp> of an SVG <desc>', '<svg><desc><xmp>@if (a) { x }</xmp></desc></svg>', '@if (a) { x }'],
    ['an @if in a <textarea> of a MathML <mtext>', '<math><mtext><textarea>@if (a) { x }</textarea></mtext></math>', '@if (a) { x }'],
    ['an @if in a <textarea> of an <annotation-xml> of HTML', '<math><annotation-xml encoding="text/html"><textarea>@if (a) { x }</textarea></annotation-xml></math>', '@if (a) { x }']
  ])('rejects %s, whose content the HTML parser reads as text, the markers of the server included', (_description, template, block) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: expect.stringMatching(/^A block, a @render or an element with a structural directive cannot be written inside <(textarea|title|xmp|noscript)>/),
      span: { start: template.indexOf(block), end: template.indexOf(block) + block.length }
    }));
  });

  it.each([
    ['a <b> in a <textarea>', '<textarea><b>@if (a) { x }</b></textarea>', 'textarea', 'b'],
    ['a <span> in a <title>', '<title>Hi <span>{ name }</span></title>', 'title', 'span'],
    ['a <p> in a <noscript>, which the browser running the scripts reads as text', '<noscript><p>Enable <b>{ feature }</b></p></noscript>', 'noscript', 'p']
  ])('rejects %s, whose tags would be text in the HTML of the server', (_description, template, tagName, child) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: `<${child}> cannot be written inside <${tagName}>, whose content the HTML parser reads as text: its tags would be text in the HTML of the server. Write text and interpolations only`,
      span: { start: template.indexOf(`<${child}`) + 1, end: template.indexOf(`<${child}`) + 1 + child.length }
    }));
  });

  it.each([
    ['text and interpolations in a <textarea>', '<textarea>Hello { name }</textarea>'],
    ['text and interpolations in a <noscript>', '<noscript>Enable { feature }</noscript>'],
    ['a block in the <title> of an <svg>', '<svg><title>@if (a) { x }</title></svg>'],
    ['a block in a <textarea> of an <annotation-xml> of MathML', '<math><annotation-xml encoding="MathML-Content"><textarea>@if (a) { x }</textarea></annotation-xml></math>'],
    ['a block in a <div> of a <foreignObject>', '<svg><foreignObject><div>@if (a) { x }</div></foreignObject></svg>']
  ])('accepts %s', (_description, template) => {
    expect(() => parse(template)).not.toThrow();
  });

  it('parses every kind of top-level node', () => {
    const nodes = parse('@import { A } from \'./a\'\n<div></div>hello{value}');
    expect(nodes.map(n => n.type)).toEqual([
      ASTNodeType.Import,
      ASTNodeType.Element,
      ASTNodeType.Text,
      ASTNodeType.Interpolation
    ]);
  });

  it('assigns fallback spans to nodes without their own', () => {
    const [node] = parse('hello');
    expect(node.span).toEqual({ start: 0, end: 5 });
  });

  it('falls back to the token span when a state leaves the cursor before the first token', () => {
    const tokens: Token[] = [{ type: TokenType.TEXT, parts: ['a'], span: { start: 3, end: 4 } }];
    const parser = new Parser('abcd', tokens) as unknown as { _states: Record<number, unknown>, parseNode(): { span: unknown } };
    parser._states[TokenType.TEXT] = () => ({ type: ASTNodeType.Text, value: 'a' });

    expect(parser.parseNode().span).toEqual({ start: 3, end: 4 });
  });

  it('returns undefined from parseNode at the end of the token stream', () => {
    const parser = new Parser('', []) as unknown as { parseNode(): unknown };
    expect(parser.parseNode()).toBeUndefined();
  });

  it('throws for a token with no registered transition function', () => {
    const tokens: Token[] = [{ type: TokenType.BLOCK_CLOSE, span: { start: 0, end: 1 } }];
    expect(() => new Parser('}', tokens).parse()).toThrow('No transition function for token of type BLOCK_CLOSE');
  });

  it('formats errors with the position and source excerpt', () => {
    expect(() => parse('hello {a = 1}')).toThrow(/^\[Parser\] \[Ln 1, Col \d+\] - /);
  });

  it.each([
    ['the part of an error with its own span', '<p>\n  { a b }</p>', '[Ln 2, Col 7]'],
    ['the start of the node failing without a span of its own', '<p>\n  <i>', '[Ln 2, Col 3]']
  ])('reports the position of %s, as the editor underlines it', (_name, template, position) => {
    expect(() => parse(template)).toThrow(`[Parser] ${position} - `);
  });

  it('formats errors raised while the cursor is at the end of the stream', () => {
    const tokens: Token[] = [{ type: TokenType.TAG_OPEN_NAME, parts: ['div'], span: { start: 0, end: 4 } }];
    expect(() => new Parser('<div', tokens).parse()).toThrow('[Parser]');
  });

  it.each([
    ['@client', '@client ', 'Unexpected end of template: expected BLOCK_CLOSE'],
    ['@placeholder', '@client {}@placeholder ', 'Unexpected end of template: expected BLOCK_CLOSE'],
    ['@if', '@if (a) ', 'Unexpected end of template: expected BLOCK_CLOSE'],
    ['@else', '@if (a) {}@else ', 'Unexpected end of template: expected BLOCK_CLOSE'],
    ['@for', '@for (item of items) ', 'Unexpected end of template: expected BLOCK_CLOSE'],
    ['@hydrate', '@hydrate (idle) ', 'Unexpected end of template: expected BLOCK_CLOSE']
  ])('reports the end of the template after the keyword of %s, without parsing the template again from its first token', (_name, block, detail) => {
    const template = `<p>a</p>\n${block}`;

    expect(() => parse(template)).toThrow(expect.objectContaining({ detail, span: { start: 9, end: template.length } }));
  });

  it('reports the span carried by the error, or the one of the node being parsed', () => {
    const capture = (template: string): TemplateError => {
      try {
        parse(template);
      } catch (err) {
        return err as TemplateError;
      }

      throw new Error('Expected the template to fail');
    };

    // The assignment operator of the expression
    expect(capture('hello {a = 1}').span).toEqual({ start: 9, end: 10 });
    expect(capture('hello {a = 1}').detail).toBe('\'FirstAssignment\' is not allowed inside template expressions.');
    expect(capture('<div></div></span>').span).toEqual({ start: 11, end: 18 });
  });

  it.each([
    ['<p>{ /}/.test(name()) }</p>', 5, 8],
    ['<p>{ name().replace(/\'/g, \'\') }</p>', 20, 24],
    ['<p title="{ !/"/.test(name()) }"></p>', 13, 16],
    ['<p>{ url().replace(/^https?:\\/\\//, \'\') }</p>', 19, 33],
    ['<p>{ `${ /}/.test(name()) }` }</p>', 9, 12],
    ['<p class.a="{ /}/.test(name()) }">a</p>', 14, 17],
    ['<p @@tip(text="{ /}/.source }")>a</p>', 17, 20],
    ['<p (click)="go(/,/.test(name()), 1)">a</p>', 15, 18],
    ['<p @if (/\\)/.test(name())) { title="x" }>a</p>', 8, 12],
    ['@if (/\\)/.test(name())) { <p>a</p> }', 5, 9],
    ['@let found = /;/.test(name());', 13, 16],
    ['@switch (kind()) { @case (/a,b/, 2) { x } }', 26, 31],
    ['@switch (kind()) { @case (2, /a,b/) { x } }', 29, 34],
    ['<p @switch (kind()) { @case (2, /a,b/) { title="x" } }></p>', 32, 37],
    ['@render row(/)/)', 12, 15],
    ['<template row(pattern = /)/)><p>a</p></template>', 24, 27]
  ])('rejects a regular expression literal by its name, whatever it holds: %s', (template, start, end) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: '\'RegularExpressionLiteral\' is not allowed inside template expressions.',
      span: { start, end }
    }));
  });

  it.each([
    ['<p>{ a + / }</p>', '\'a + /\' is not a valid expression: Unterminated regular expression literal.', 9, 10],
    ['<a href="{ /users }">Users</a>', '\'/users\' is not a valid expression: Unterminated regular expression literal.', 11, 17],
    ['<img alt="{ a + / }" />', '\'a + /\' is not a valid expression: Unterminated regular expression literal.', 16, 17],
    ['<a href="{ /users }" title="a/b">Users</a>', '\'/users\' is not a valid expression: Unterminated regular expression literal.', 11, 17],
    ['<a title="{ /users }" href="/docs/intro">Users</a>', '\'/users\' is not a valid expression: Unterminated regular expression literal.', 12, 18],
    ['<p>Path: { /home }, see <a href="/docs">docs</a></p>', '\'/home\' is not a valid expression: Unterminated regular expression literal.', 11, 16],
    ['<p title="{ a ? / : b }" alt="{ c/d }"></p>', '\'a ? / : b\' is not a valid expression: Unterminated regular expression literal.', 16, 21],
    ['<p>{ a + / }<b>/</b></p>', '\'a + /\' is not a valid expression: Unterminated regular expression literal.', 9, 10],
    ['<p>{ a + / } see http://x.org</p>', '\'a + /\' is not a valid expression: Unterminated regular expression literal.', 9, 10]
  ])('reports a / opening no regular expression literal where it is written, the whitespace of the template ending the literal: %s', (template, detail, start, end) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({ detail, span: { start, end } }));
  });

  it.each([
    ['<p>{a+/}</p>', '\'a+/\' is not a valid expression: Unterminated regular expression literal.', 6, 7],
    ['<img alt="{a+/}"/>', '\'a+/\' is not a valid expression: Unterminated regular expression literal.', 13, 14],
    ['<p>{a+/}</p\n>', 'Tag close name cannot contain spaces', 8, 11]
  ])('reports a / opening no regular expression literal where it is written, the tag closing its line read as a tag: %s', (template, detail, start, end) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({ detail, span: { start, end } }));
  });

  it.each([
    ['<a href="{/users}">a/b</a>', '\'/users\' is not a valid expression: Unterminated regular expression literal.', 10, 16],
    ['<p>{a+/}<b>/</b></p>', '\'a+/\' is not a valid expression: Unterminated regular expression literal.', 6, 7]
  ])('reports a / opening no regular expression literal where it is written, the / closing its line followed by what follows no value: %s', (template, detail, start, end) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({ detail, span: { start, end } }));
  });

  it('accepts the @import statements at the beginning of the template, separated by spaces and semicolons', () => {
    const nodes = parse('\n@import { A } from \'./a\';\n  @import { B } from \'./b\'\n\n<div></div>');

    expect(nodes.filter(({ type }) => type === ASTNodeType.Import)).toHaveLength(2);
  });

  it('accepts the @import statements of a template starting with a byte order mark, which is no content', () => {
    const nodes = parse('\uFEFF@import { A } from \'./a\';\n<div></div>');

    expect(nodes.map(({ type }) => type)).toEqual([ASTNodeType.Import, ASTNodeType.Element]);
  });

  it('keeps a text made of a no-break space as a node, and drops the whitespace laying out the template', () => {
    const nodes = parse('<tr>\n  <td>\u00A0</td>\n  <td> </td>\n</tr>');

    expect(nodes).toEqual([expect.objectContaining({
      children: [
        expect.objectContaining({ tagName: 'td', children: [expect.objectContaining({ type: ASTNodeType.Text, value: '\u00A0' })] }),
        expect.objectContaining({ tagName: 'td', children: [] })
      ]
    })]);
  });

  it.each([
    ['text', '@import { A } from \'./a\';\nhello\n@import { B } from \'./b\';'],
    ['a no-break space, a text the browser renders', '@import { A } from \'./a\';\n\u00A0\n@import { B } from \'./b\';'],
    ['an element', '<p></p>\n@import { A } from \'./a\';'],
    ['an interpolation', '{ a }@import { A } from \'./a\';'],
    ['a block', '@if (a) { x }\n@import { A } from \'./a\';'],
    ['an element enclosing it', '@import { A } from \'./a\';\n<div>@import { B } from \'./b\'</div>'],
    ['a block enclosing it', '@if (a) { @import { A } from \'./a\' }']
  ])('rejects an @import statement after %s', (_name, template) => {
    expect(() => parse(template)).toThrow('An @import statement must be at the beginning of the template, before any other content');
  });

  it('does not wrap errors more than once when parsing nested nodes', () => {
    let message = '';
    try {
      parse('<div>{a = 1}</div>');
    } catch (err) {
      message = `${err}`;
    }

    expect(message.match(/\[Parser\]/g)).toHaveLength(1);
  });
});

describe('Parser with extensions', () => {
  it('rejects a token of an extension that no parser function and no block reads', () => {
    const registry = createRegistry([{
      name: 'x',
      apiVersion: 1,
      lexer: { blocks: [{ keyword: 'own', state: 'own' }], states: { own: () => ({ state: LexerState.TEXT, tokens: [{ type: TokenType.EXTENSION, extension: 'x', kind: 'stray', span: { start: 5, end: 6 } }] }) } },
      parser: { own: (cursor) => { cursor.advance(); return { type: ASTNodeType.Extension, extension: 'x', kind: 'own', parameters: [], children: [], branches: [], data: {} } as never; } },
      typeCheck: { own: () => [] },
      clientGenerator: { own: async () => undefined }
    }]);
    const template = '@own ';

    expect(() => new Parser(template, new Lexer(template, registry).tokenize(), registry).parse()).toThrow(TemplateError);
  });
});
