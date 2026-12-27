import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { InterpolationExpressionToken } from '../../../lexer/types/tokens/interpolation-expression-token.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { Parser } from '../../parser/parser';
import { ASTNodeType } from '../../types/node.enum';
import type { ElementNode } from '../../types/nodes/element-node.type';
import type { InterpolationNode } from '../../types/nodes/interpolation-node.type';
import { getTemplateSpan } from '../../utils/expression-validator/expression-validator';
import { parseInterpolation } from './parse-interpolation.state';

const run = (template: string) => {
  const cursor = new ParserCursor(template, new Lexer(template).tokenize());
  return parseInterpolation(cursor, () => undefined, cursor.peek() as InterpolationExpressionToken);
};

describe('parseInterpolation', () => {
  it('parses an expression interpolation', () => {
    const node = run('{ value }');
    expect(node.type).toBe(ASTNodeType.Interpolation);
    expect(node.expression.getText()).toBe('value');
  });

  it('parses a template literal interpolation', () => {
    expect(run('{`a ${b}`}').expression.getText()).toBe('`a ${b}`');
  });

  it('throws for a disallowed expression', () => {
    expect(() => run('{ a = 1 }')).toThrow();
  });

  it('tells the interpolation with two braces of other frameworks, on what is between the outer ones', () => {
    expect(() => run('{{ user.name }}')).toThrow(expect.objectContaining({ message: 'An interpolation has one brace on each side: write { user.name }, not {{ user.name }}.', cause: { start: 1, end: 14 } }));
    expect(() => run('{{ count() }}')).toThrow('An interpolation has one brace on each side: write { count() }, not {{ count() }}.');
    // An object literal, which an input may take
    expect(run('{{ name }}').expression.getText()).toBe('{ name }');
  });

  it('locates the expression in the template', () => {
    const template = '<a>{  user.name }</a>';
    const [node] = new Parser(template, new Lexer(template).tokenize()).parse() as ElementNode[];
    const [interpolation] = node.children as InterpolationNode[];

    expect(getTemplateSpan(interpolation.expression)).toEqual({ start: 6, end: 15 });
  });

  it('parses the cast closing the interpolation, which the interpolation spans', () => {
    const template = '{ first ?? second as Map<string, number> }';
    const node = run(template);

    expect(node.expression.getText()).toBe('first ?? second');
    expect(node.cast).toEqual({ text: 'Map<string, number>', span: { start: template.indexOf('Map'), end: template.indexOf(' }') } });
    expect(node.span.end).toBe(template.length);
  });

  it('parses an interpolation without cast', () => {
    expect(run('{ value }')).not.toHaveProperty('cast');
  });
});
