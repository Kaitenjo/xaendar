import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import type { Token } from '../../../lexer/types/token.type';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { TemplateError } from '../../../models/template-error/template-error.model';
import { Parser } from '../../parser/parser';
import { ASTNodeType } from '../../types/node.enum';
import type { AwaitNode } from '../../types/nodes/await-node.type';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse();

/**
 * The error of a template, as its message and the text of the template it points to.
 */
const failure = (template: string) => {
  try {
    parse(template);
  } catch (error) {
    const { detail, span } = error as TemplateError;
    return [detail, template.slice(span.start, span.end)];
  }

  return undefined;
};

describe('parseAwait', () => {
  it('parses the resources and the content, without the blocks following it', () => {
    const template = '@await (user, store.posts()) { <b></b> } <i></i>';
    const [node, after] = parse(template) as AwaitNode[];

    expect(node).toMatchObject({ type: ASTNodeType.Await, loading: null, error: null, span: { start: 0, end: template.indexOf('}') + 1 } });
    expect(node.resources.map(resource => resource.getText())).toEqual(['user', 'store.posts()']);
    expect(node.resourceSpans.map(({ start, end }) => template.slice(start, end))).toEqual(['user', 'store.posts()']);
    expect(node.children).toHaveLength(1);
    expect(after.type).toBe(ASTNodeType.Element);
  });

  it.each([
    ['@loading then @error', '@await (user) { a } @loading { b } @error (failure) { c }'],
    ['@error then @loading', '@await (user) { a } @error (failure) { c } @loading { b }']
  ])('parses its @loading and its @error, %s', (_order, template) => {
    const [node] = parse(template) as AwaitNode[];

    expect(node.loading).toEqual({ type: ASTNodeType.Loading, children: [expect.objectContaining({ type: ASTNodeType.Text })], span: expect.any(Object) });
    expect(template.slice(node.loading!.span.start, node.loading!.span.end)).toBe('@loading { b }');
    expect(node.error).toMatchObject({ type: ASTNodeType.Error, name: 'failure', children: [{ type: ASTNodeType.Text }] });
    expect(template.slice(node.error!.nameSpan!.start, node.error!.nameSpan!.end)).toBe('failure');
    expect(template.slice(node.error!.span.start, node.error!.span.end)).toBe('@error (failure) { c }');
    expect(node.span).toEqual({ start: 0, end: template.length });
  });

  it('parses an @error naming no error', () => {
    const [node] = parse('@await (user) { a } @error { c }') as AwaitNode[];

    expect(node.error).toMatchObject({ type: ASTNodeType.Error, children: [{ type: ASTNodeType.Text }] });
    expect(node.error!.name).toBeUndefined();
  });

  it.each([
    ['@loading', '@await (user) { a } @loading { b } @loading { c }'],
    ['@error', '@await (user) { a } @error { b } @error { c }']
  ])('rejects %s declared twice, on its second keyword', (keyword, template) => {
    expect(failure(template)).toEqual([`${keyword} is declared twice for this @await`, `${keyword} `]);
  });

  it('rejects the parameters of its @loading', () => {
    expect(failure('@await (user) { a } @loading (after 100ms) { b }'))
      .toEqual(['The @loading of an @await takes no parameters: it is rendered while one of its resources loads', 'after 100ms']);
  });

  it('rejects a name of the error a template cannot declare', () => {
    expect(failure('@await (user) { a } @error (root) { b }')?.[1]).toBe('root');
  });

  it.each([
    ['an invalid expression', '@await (user, a +) { b }', ''],
    ['an empty list', '@await () { b }', ''],
    ['a list ending with a comma', '@await (user,) { b }', '']
  ])('rejects %s among its resources', (_name, template, text) => {
    expect(failure(template)?.[1]).toBe(text);
  });

  it('leaves a @placeholder to the block it should follow', () => {
    expect(failure('@await (user) { a } @placeholder { b }')).toEqual(['@placeholder must follow the block of a @client or a @defer', '@placeholder ']);
  });

  it('expects the resources after the keyword', () => {
    const tokens: Token[] = [{ type: TokenType.AWAIT, span: { start: 0, end: 6 } }];
    expect(() => new Parser('', tokens).parse()).toThrow('Expected CONDITION after AWAIT, got EOF');
  });
});
