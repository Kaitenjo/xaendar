import { describe, expect, it } from 'vitest';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { InterpolationNode } from '../../../parser/types/nodes/interpolation-node.type';
import { validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { TypeCheckContext } from '../../models/context/context';
import { line } from '../line-builder/line-builder.utils';
import { mappedExpression, mappedInterpolation } from './mapped-expression.utils';

describe('mappedExpression', () => {
  const span = { start: 0, end: 20 };

  it('maps the whole fragment and, finely, the identifiers and the verbatim pieces of the expression, then each node reading a member onto its span', () => {
    // `{ user.name + 1 }`: the expression starts at offset 2
    const { node } = validateExpression('user.name + 1', 2);

    const { text, mappings } = line(mappedExpression(node, new TypeCheckContext(), span, ';'));
    const [whole, ...segments] = mappings!;

    expect(text).toBe('root.user.name + 1;');
    expect(whole).toEqual({ columnStart: 0, columnEnd: 19, original: span });
    // The resolved identifier: `user` in `root.user`
    expect(segments).toContainEqual({ columnStart: 5, columnEnd: 9, original: { start: 2, end: 6 } });
    // The pieces copied verbatim: the name of the member and the literal
    expect(segments).toContainEqual({ columnStart: 10, columnEnd: 14, original: { start: 7, end: 11 } });
    expect(segments).toContainEqual({ columnStart: 17, columnEnd: 18, original: { start: 14, end: 15 } });
    // The finer mappings covering as many columns as characters of the template but the ones of what reads a member
    expect(segments.filter(({ columnStart, columnEnd, original }) => columnEnd - columnStart !== original.end - original.start)).toEqual([
      { columnStart: 0, columnEnd: 9, original: { start: 2, end: 6 } },
      { columnStart: 0, columnEnd: 14, original: { start: 2, end: 11 } },
      { columnStart: 0, columnEnd: 18, original: { start: 2, end: 15 } }
    ]);
  });

  it('resolves the expression with the given options', () => {
    const { node } = validateExpression('item', 0);

    expect(line(mappedExpression(node, new TypeCheckContext(), span, '', { resolver: '' })).text).toBe('item');
  });

  it('maps only the whole fragment when the offset of the expression is not known', () => {
    const { node } = validateExpression('user');

    expect(line(mappedExpression(node, new TypeCheckContext(), span)).mappings).toEqual([{ columnStart: 0, columnEnd: 9, original: span }]);
  });

  it('records the calls of the variables of the template, mapped onto their names, in the outermost scope', () => {
    const context = new TypeCheckContext();
    context.addUnresolvableIdentifier('row', 'variable');
    context.addUnresolvableIdentifier('field');
    const nested = new TypeCheckContext(context);

    mappedExpression(validateExpression('row().name + field() + count()', 2).node, nested, span);

    expect(context.variableCalls).toEqual([{ name: 'row', span: { start: 2, end: 5 } }]);
    expect(nested.variableCalls).toBe(context.variableCalls);
  });

  it('records no call of a variable whose offset in the template is not known', () => {
    const context = new TypeCheckContext();
    context.addUnresolvableIdentifier('row', 'variable');

    mappedExpression(validateExpression('row()').node, context, span);

    expect(context.variableCalls).toBeUndefined();
  });
});

describe('mappedInterpolation', () => {
  const interpolation = (template: string, expression: string, cast?: string): InterpolationNode => {
    const node: InterpolationNode = { type: ASTNodeType.Interpolation, expression: validateExpression(expression, template.indexOf(expression)).node, span: { start: 0, end: template.length } };
    if (cast) {
      node.cast = { text: cast, span: { start: template.indexOf(cast), end: template.indexOf(cast) + cast.length } };
    }

    return node;
  };

  it('resolves the expression of an interpolation, mapped onto the expression, not onto the braces around it', () => {
    const template = '{ user }';
    const { text, mappings } = line(mappedInterpolation(interpolation(template, 'user'), new TypeCheckContext(), ';'));

    expect(text).toBe('root.user;');
    expect(mappings).toContainEqual({ columnStart: 0, columnEnd: 10, original: { start: 2, end: 6 } });
    expect(mappings).toContainEqual({ columnStart: 5, columnEnd: 9, original: { start: 2, end: 6 } });
  });

  it('maps an interpolation onto its cast too, and the one of a two-way binding onto its target alone', () => {
    const template = '{ user as User }';
    const cast = line(mappedInterpolation(interpolation(template, 'user', 'User'), new TypeCheckContext(), ';'));
    // The expression of `[(value)]="count"` is `count()`, the span of the interpolation the one of `count`
    const twoWay: InterpolationNode = { type: ASTNodeType.Interpolation, expression: validateExpression('count()', 10).node, span: { start: 10, end: 15 } };

    expect(cast.mappings![0]).toEqual({ columnStart: 0, columnEnd: 22, original: { start: 2, end: 14 } });
    expect(line(mappedInterpolation(twoWay, new TypeCheckContext())).mappings![0]).toEqual({ columnStart: 0, columnEnd: 12, original: { start: 10, end: 15 } });
  });

  it('casts the expression to the type of its cast, mapped onto the type', () => {
    const template = '{ user as User }';
    const { text, mappings } = line(mappedInterpolation(interpolation(template, 'user', 'User'), new TypeCheckContext(), ';'));

    expect(text).toBe('((root.user) as User);');
    expect(mappings).toContainEqual({ columnStart: 7, columnEnd: 11, original: { start: 2, end: 6 } });
    expect(mappings).toContainEqual({ columnStart: 16, columnEnd: 20, original: { start: 10, end: 14 } });
  });
});
