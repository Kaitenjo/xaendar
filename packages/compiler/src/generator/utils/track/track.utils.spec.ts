import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import type { ForNode } from '../../../parser/types/nodes/for-node.type';
import type { ContextCache } from '../../../types/context-cache.type';
import { GeneratorContext } from '../../context/context';
import { resolveImplicit, resolveTrack } from './track.utils';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as ForNode;

describe('resolveTrack()', () => {
  it('passes the context, the item and the implicit variables, read as written, resolving the other names in the scope of the @for', () => {
    const context = new GeneratorContext({} as ContextCache);
    context.addIdentifier('prefix', 'variable');

    expect(resolveTrack(parse('@for (item of items; track prefix + item.id + $index + other) { x }'), context)).toMatchObject({
      expression: '_read(context, 0, 5) + item.id + $index + this.other',
      variables: [0],
      parameters: 'context, item, $index, $first, $last, $even, $odd, $count'
    });
  });

  it('reads an item or an alias named context through __context, and names the item without alias apart from the aliases', () => {
    const context = new GeneratorContext({} as ContextCache);

    expect(resolveTrack(parse('@for (context of items; track context.id) { x }'), context)).toMatchObject({ expression: '__context.id', parameters: 'context, __context, $index, $first, $last, $even, $odd, $count' });
    expect(resolveTrack(parse('@for (items; track ctx; context = $index, _ = $count, __ = $odd) { x }'), context).parameters).toBe('context, ___, __context, $first, $last, $even, __, _');
  });
});

describe('resolveImplicit()', () => {
  it('gives the alias of an implicit variable, or its own name', () => {
    const node = parse('@for (item of items; track item; i = $index) { x }');

    expect(resolveImplicit(node, '$index')).toBe('i');
    expect(resolveImplicit(node, '$count')).toBe('$count');
  });
});
