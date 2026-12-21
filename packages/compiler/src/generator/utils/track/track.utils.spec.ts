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
      parameters: 'context, item, $index'
    });
  });

  it('leaves out the parameters after the last one the expression reads, the item without alias kept before a variable read', () => {
    const context = new GeneratorContext({} as ContextCache);

    expect(resolveTrack(parse('@for (item of items; track $count) { x }'), context).parameters).toBe('context, item, $index, $first, $last, $even, $odd, $count');
    expect(resolveTrack(parse('@for (items; track $index) { x }'), context).parameters).toBe('context, _, $index');
    expect(resolveTrack(parse('@for (item of items; track id) { x }'), context).parameters).toBe('context');
    expect(resolveTrack(parse('@for (items; track id) { x }'), context).parameters).toBe('context');
  });

  it('reads an item or an alias named context through __context, and names the item without alias apart from the aliases', () => {
    const context = new GeneratorContext({} as ContextCache);

    expect(resolveTrack(parse('@for (context of items; track context.id) { x }'), context)).toMatchObject({ expression: '__context.id', parameters: 'context, __context' });
    expect(resolveTrack(parse('@for (items; track ctx + _; context = $index, _ = $count) { x }'), context).parameters).toBe('context, __, __context, $first, $last, $even, $odd, _');
  });

  it('reads an item or an alias named like a helper the expression writes through a parameter that does not hide it', () => {
    const context = new GeneratorContext({} as ContextCache);
    context.addIdentifier('prefix', 'variable');

    expect(resolveTrack(parse('@for (_read of items; track prefix + _read.id + _templateRef; _templateRef = $index) { x }'), context)).toMatchObject({
      expression: '_read(context, 0, 5) + __read.id + __templateRef',
      parameters: 'context, __read, __templateRef'
    });
  });

  it('reads an item named like the object the globals of the browser are read from through a parameter that does not hide it', () => {
    const context = new GeneratorContext({} as ContextCache);

    expect(resolveTrack(parse('@for (globalThis of items; track globalThis.id + innerWidth) { x }'), context, { browserGlobals: 'globalThis' })).toMatchObject({
      expression: '__globalThis.id + globalThis.innerWidth',
      parameters: 'context, __globalThis'
    });
    expect(resolveTrack(parse('@for (globalThis of items; track globalThis.id) { x }'), context).parameters).toBe('context, globalThis');
  });

  it('reads an item or an alias named like the constant of the module a template is read through through a parameter that does not hide it', () => {
    const context = new GeneratorContext({} as ContextCache);
    context.addIdentifier('row', 'template', 'template_row_0$template');
    context.addIdentifier('cell', 'template', 'template_cell_9');
    const scope = new GeneratorContext(context, undefined, 'declarations');

    expect(resolveTrack(parse('@for (template_row_0$template of items; track key(template_row_0$template, row, cell, template_cell_9); template_cell_9 = $index) { x }'), scope)).toMatchObject({
      expression: 'this.key(__template_row_0$template, _templateRef(context, 0, template_row_0$template), _templateRef(context, 0, template_cell_9), __template_cell_9)',
      parameters: 'context, __template_row_0$template, __template_cell_9'
    });
  });
});

describe('resolveImplicit()', () => {
  it('gives the alias of an implicit variable, or its own name', () => {
    const node = parse('@for (item of items; track item; i = $index) { x }');

    expect(resolveImplicit(node, '$index')).toBe('i');
    expect(resolveImplicit(node, '$count')).toBe('$count');
  });
});
