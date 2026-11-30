import { describe, expect, it } from 'vitest';
import { Lexer } from '../../lexer/lexer/lexer';
import { TokenType } from '../../lexer/types/token-type.enum';
import { Token } from '../../lexer/types/token.type';
import { TemplateError } from '../../models/template-error/template-error.model';
import { ASTNodeType } from '../types/node.enum';
import { Parser } from './parser';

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
    ['a missing argument of @render', '@render row(, item)', 'misses an expression'],
    ['an empty condition of @if', '@if () { x }', 'Expected an expression'],
    ['a missing argument of an event handler', '<button (click)="a(, 1)"></button>', 'Expected an expression'],
    ['an empty interpolation of a property', '<p title="{}"></p>', 'Expected an expression']
  ])('rejects %s, which would be written as nothing', (_description, template, detail) => {
    expect(() => parse(template)).toThrow(detail);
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
    expect(() => parse('<div></div></span>')).toThrow('No transition function for token of type TAG_CLOSE_NAME');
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

  it('accepts the @import statements at the beginning of the template, separated by spaces and semicolons', () => {
    const nodes = parse('\n@import { A } from \'./a\';\n  @import { B } from \'./b\'\n\n<div></div>');

    expect(nodes.filter(({ type }) => type === ASTNodeType.Import)).toHaveLength(2);
  });

  it.each([
    ['text', '@import { A } from \'./a\';\nhello\n@import { B } from \'./b\';'],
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
