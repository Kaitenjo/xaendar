import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import type { ASTNode } from '../../../parser/types/ast.type';
import type { ForNode } from '../../../parser/types/nodes/for-node.type';
import type { InterpolationNode } from '../../../parser/types/nodes/interpolation-node.type';
import { validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { checkVariableOrder } from './variable-order.utils';
import { parseTemplate } from '../../../compile/compile';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { defineExtension } from '../../../extension/utils/define-extension/define-extension.utils';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse();

/**
 * Returns the messages of the errors of a template, with the text of the template each one points to.
 */
const errorsOf = (template: string, ast: ASTNode[] = parse(template)) => checkVariableOrder(ast)?.map(({ message, cause }) => {
  const { start, end } = cause as { start: number, end: number };
  return [message, template.slice(start, end)];
});

const readBefore = (name: string) => `"${name}" is read before the element it names is created: only an event handler or the content of a @defer can read an element ref declared after it`;
const readByTrack = (name: string) => `The track expression of a @for cannot read the element ref "${name}": track the item, a property of it, or $index`;

describe('checkVariableOrder', () => {
  it('accepts the reads of an element ref after its element, in its own bindings and in its children', () => {
    expect(errorsOf('<output name="{ field.name }" #field title="{ field.value }"><b>{ field.value }</b></output><p>{ field.value }</p>')).toBeUndefined();
  });

  it('accepts the reads of the event handlers, which run once the template is rendered', () => {
    expect(errorsOf('<button (click)="pick(field, field.value)">Pick</button><label><input #field /></label>')).toBeUndefined();
  });

  it('reports a read evaluated as soon as its part is rendered, before the element of the variable, pointing to the read', () => {
    expect(errorsOf('<p title="{ field.value }">{ field.value }</p><label><input #field /></label>')).toEqual([
      [readBefore('field'), 'field'],
      [readBefore('field'), 'field']
    ]);
  });

  it('ignores the names of the members, the keys of the objects, and the names the template doesn\'t declare', () => {
    expect(errorsOf('<p>{ item.field } { { field: 1 } } { other } { Math.max(1, 2) }</p><input #field />')).toBeUndefined();
  });

  it('ignores the types of the casts, which read nothing', () => {
    expect(errorsOf('<p>{ format(value as field) }</p><input #field />')).toBeUndefined();
  });

  it('accepts templates sharing a name, as the columns given to a table do', () => {
    expect(errorsOf('<a-table><template column()>{ a }</template><template column()>{ a }</template></a-table>@let a = 1;')).toBeUndefined();
  });

  it('reports a read in a shorthand property', () => {
    expect(errorsOf('<p>{ { field } }</p><input #field />')).toEqual([[readBefore('field'), 'field']]);
  });

  describe('blocks', () => {
    it('checks the condition of an @if and of its @else if in the enclosing scope, and each branch in a scope of its own', () => {
      const template = [
        '@if (first.checked) { <p>{ inner.value } { first.value }</p><input #inner /> }',
        '@else if (second.checked) { <input #inner /><p>{ inner.value }</p> }',
        '@else { <p>{ inner.value }</p> }',
        '<input #first /><input #second />'
      ].join('');

      expect(errorsOf(template)).toEqual([
        [readBefore('first'), 'first'],
        [readBefore('inner'), 'inner'],
        [readBefore('first'), 'first'],
        [readBefore('second'), 'second']
      ]);
    });

    it('resolves a name to the innermost scope declaring it', () => {
      expect(errorsOf('<input #field />@if (open()) { <p>{ field.value }</p><select #field /> }')).toEqual([[readBefore('field'), 'field']]);
    });

    it('checks the expression of a @switch in the enclosing scope, and each case in a scope of its own', () => {
      expect(errorsOf('@switch (field.value) { @case (\'a\') { <p>{ inner.value }</p><input #inner /> } }<input #field />')).toEqual([
        [readBefore('field'), 'field'],
        [readBefore('inner'), 'inner']
      ]);
    });

    it('checks the values of the cases of a @switch in the enclosing scope, read before any case renders', () => {
      expect(errorsOf('@switch (title) { @case (\'a\', box.value) { a } @case (later) { b } @default { c } }<input #box />@let later = 1;')).toEqual([
        [readBefore('box'), 'box'],
        ['"later" is read before its @let: only an event handler or the content of a @defer can read a @let declared after it', 'later']
      ]);
    });

    it('checks the iterable of a @for in the enclosing scope, and its body in the scope of the loop, where its variables exist from the start', () => {
      expect(errorsOf('@for (item of field.items; track item; index = $index) { <p>{ item } { index } { $odd } { row.value }</p><input #row /> }<input #field />')).toEqual([
        [readBefore('field'), 'field'],
        [readBefore('row'), 'row']
      ]);
    });

    it('checks the content of a @client and its @placeholder in scopes of their own', () => {
      expect(errorsOf('@client { <p>{ inner.value }</p><input #inner /> } @placeholder { <input #inner /><p>{ other.value }</p><input #other /> }')).toEqual([
        [readBefore('inner'), 'inner'],
        [readBefore('other'), 'other']
      ]);
      expect(errorsOf('@client { <input #inner /><p>{ inner.value }</p> }')).toBeUndefined();
    });

    it('checks the content of a @try and its @catch in scopes of their own, the error existing from the start of the @catch', () => {
      expect(errorsOf('@try { <p>{ inner.value }</p><input #inner /> } @catch (error) { <p>{ error } { other.value }</p><input #other /> }')).toEqual([
        [readBefore('inner'), 'inner'],
        [readBefore('other'), 'other']
      ]);
      expect(errorsOf('@try { } @catch { <input #inner /><p>{ inner.value }</p> }')).toBeUndefined();
    });

    it('checks the expression of when of a @hydrate in the enclosing scope, and its content in a scope of its own', () => {
      const template = [
        '@hydrate (idle, when field.checked) { <p>{ inner.value }</p><input #inner /> }',
        '<p>{ inner.value }</p><input #field />'
      ].join('');

      expect(errorsOf(template)).toEqual([
        [readBefore('field'), 'field'],
        [readBefore('inner'), 'inner']
      ]);
    });

    it('checks the resources of an @await in the enclosing scope, and its content and each block following it in a scope of its own', () => {
      const template = [
        '@await (field.value, other) { <p>{ a.value }</p><input #a /> }',
        ' @loading { <p>{ b.value }</p><input #b /> }',
        ' @error (error) { <p>{ error } { c.value }</p><input #c /> }',
        '<input #field />',
        '@await (field.value) { x }'
      ].join('');

      expect(errorsOf(template)).toEqual([
        [readBefore('field'), 'field'],
        [readBefore('a'), 'a'],
        [readBefore('b'), 'b'],
        [readBefore('c'), 'c']
      ]);
    });

    it('checks the expression of when of a @defer in the enclosing scope, and the content and each block following it in a scope of its own', () => {
      const template = [
        '@defer (when field.checked) { <p>{ a.value }</p><input #a /> }',
        ' @placeholder { <p>{ b.value }</p><input #b /> }',
        ' @loading { <p>{ c.value }</p><input #c /> }',
        ' @error (error) { <p>{ error } { d.value }</p><input #d /> }',
        '<input #field />'
      ].join('');

      expect(errorsOf(template)).toEqual([
        [readBefore('field'), 'field'],
        [readBefore('a'), 'a'],
        [readBefore('b'), 'b'],
        [readBefore('c'), 'c'],
        [readBefore('d'), 'd']
      ]);
      expect(errorsOf('@defer (idle) { a }')).toBeUndefined();
    });

    it('lets the content, the @loading and the @error of a @defer, rendered once the template is, read what is declared after the block', () => {
      const template = [
        '@defer (idle) { <p>{ field.value } { total }</p>@render row() }',
        ' @loading { { field.value } { total } }',
        ' @error { { field.value } }',
        '<input #field />@let total = 1;<template row()>{ field.value }</template>',
        '<template card()>@defer { { other.value } }</template>@render card()<input #other />'
      ].join('');

      expect(errorsOf(template)).toBeUndefined();
      // The content of a @hydrate is rendered where the server rendered it, before what follows it
      expect(errorsOf('@hydrate (idle) { { field.value } }<input #field />')).toEqual([[readBefore('field'), 'field']]);
    });

    it('checks the expressions of the triggers evaluated where the block is, but not the element refs they watch, read once it is rendered', () => {
      const template = [
        '@defer (hover(more), visible(more, { rootMargin: field.value }), prefetch when other.checked) { a }',
        '<button #more></button><input #field /><input #other />'
      ].join('');

      expect(errorsOf(template)).toEqual([
        [readBefore('field'), 'field'],
        [readBefore('other'), 'other']
      ]);
      expect(errorsOf('@hydrate (prefetch visible({ threshold: 1 })) { <b></b> }')).toBeUndefined();
      expect(errorsOf('@hydrate (visible) { <b></b> }')).toBeUndefined();
    });

    it('reports an element ref read by the track expression of a @for, declared by its body or outside of it', () => {
      expect(errorsOf('<input #field />@for (item of items(); track field.value + row.value + item) { <input #row /> }')).toEqual([
        [readByTrack('field'), 'field'],
        [readByTrack('row'), 'row']
      ]);
    });
  });

  describe('bindings', () => {
    it('checks the conditions and the bindings of the conditional bindings, nested ones included', () => {
      const template = '<p @if (field.checked) { title="{ field.value }" @if (other) { id="{ field.id }" } } @else { lang="{ field.lang }" } @switch (field.mode) { @case (1) { dir="{ field.dir }" } }></p><input #field />';

      expect(errorsOf(template)?.map(([, read]) => read)).toEqual(['field', 'field', 'field', 'field', 'field', 'field']);
    });

    it('checks the values of the cases of a switch binding', () => {
      expect(errorsOf('<p @switch (mode) { @case (1, box.value) { dir="rtl" } @default { dir="ltr" } }></p><input #box />')).toEqual([[readBefore('box'), 'box']]);
    });

    it('checks the style bindings, of the element and of its conditional bindings', () => {
      const template = '<p style.width.px="{ field.width }" @if (other) { style.color="{ field.value }" }></p><input #field />';

      expect(errorsOf(template)?.map(([, read]) => read)).toEqual(['field', 'field']);
    });

    it('checks the content of the @empty of a @for in the enclosing scope, without the variables of the loop', () => {
      expect(errorsOf('@for (item of items; track item) { } @empty { <p>{ field.value }</p> }<input #field />')).toEqual([[readBefore('field'), 'field']]);
    });

    it('checks the class bindings, of the element and of its conditional bindings', () => {
      const template = '<p class.on="{ field.checked }" @if (other) { class.big="{ field.value }" }></p><input #field />';

      expect(errorsOf(template)?.map(([, read]) => read)).toEqual(['field', 'field']);
    });

    it('checks the part bindings, of the element and of its conditional bindings', () => {
      const template = '<p part.on="{ field.checked }" @if (other) { part.big="{ field.value }" }></p><input #field />';

      expect(errorsOf(template)?.map(([, read]) => read)).toEqual(['field', 'field']);
    });

    it('checks the bindings of the directives and of the structural directives, and of the ones applied by a conditional binding', () => {
      const template = '<p @if (other) { @@tint(color="{ field.value }") *visible(when="{ field.checked }") } @@mark(text="{ field.title }") *shown(when="{ field.hidden }")></p><input #field />';

      expect(errorsOf(template)?.length).toBe(4);
    });

    it('checks the content of an element a structural directive is applied to in a scope of its own', () => {
      expect(errorsOf('<div *visible><p>{ inner.value }</p><input #inner /></div><p>{ inner.value }</p>')).toEqual([[readBefore('inner'), 'inner']]);
    });
  });

  describe('templates', () => {
    const readByRender = (name: string, callee: string) => `"${name}" is read by the template rendered by @render ${callee} before the element it names is created: render the template after the element, or read the ref from an event handler`;

    it('checks the arguments of a @render, evaluated when it is rendered', () => {
      expect(errorsOf('@render row(field.value)<input #field /><template row(value: string) />')).toEqual([[readBefore('field'), 'field']]);
    });

    it('checks the reads of the content of a template against its own element refs, and accepts its parameters and the templates', () => {
      expect(errorsOf('<template row(item: Item)><p>{ item } { other } { inner.value }</p><input #inner /><template other() /></template>')).toEqual([[readBefore('inner'), 'inner']]);
    });

    it('checks the default values of the parameters like the content of the template, against its own element refs and each @render', () => {
      expect(errorsOf('<template row(label = inner.value)><input #inner /></template>')).toEqual([[readBefore('inner'), 'inner']]);
      expect(errorsOf('@render row()<input #field /><template row(label = field.value) />')).toEqual([[readByRender('field', 'row'), 'row']]);
      expect(errorsOf('<input #field /><template row(item: Item, label = item.name + field.value) />@render row(1)')).toBeUndefined();
    });

    it('checks the element refs declared outside of a template, which its content reads, against each @render of the template', () => {
      const template = '<template row()><p>{ field.value }</p></template>@render row()<input #field />@render row()';
      expect(errorsOf(template)).toEqual([[readByRender('field', 'row'), 'row']]);
      const callee = template.indexOf('@render row()') + '@render '.length;
      expect(checkVariableOrder(parse(template))![0].cause).toEqual({ start: callee, end: callee + 3 });
    });

    it('accepts the reads of a template rendered after the elements it reads, and the reads of its event handlers', () => {
      expect(errorsOf('<input #field />@render row()<template row()><p (click)="pick(late)">{ field.value }</p></template><input #late />')).toBeUndefined();
    });

    it('spreads the reads of a template to the templates rendering it, up to the part of the template declaring what they read', () => {
      const template = [
        '@render outer()',
        '<input #field />',
        '<template outer()>@render inner()</template>',
        '<template inner()><p>{ field.value }</p></template>',
        '@render outer()'
      ].join('');
      expect(errorsOf(template)).toEqual([[readByRender('field', 'outer'), 'outer']]);
    });

    it('checks an element ref declared in the content of a template, read by a template the content renders', () => {
      expect(errorsOf('<template outer()>@render inner()<input #field /><template inner()>{ field.value }</template></template>')).toEqual([[readByRender('field', 'inner'), 'inner']]);
    });

    it('terminates on a recursive template', () => {
      expect(errorsOf('<template tree(node: Node)>{ field.value }@for (child of node.children; track child) { @render tree(child) }</template><input #field />@render tree(root)')).toBeUndefined();
    });

    it('ignores the @render of a name that is not a template, which the type-check reports', () => {
      expect(errorsOf('<input #field />@render field()')).toBeUndefined();
    });
  });

  describe('@let', () => {
    const readBeforeLet = (name: string) => `"${name}" is read before its @let: only an event handler or the content of a @defer can read a @let declared after it`;

    it('accepts the reads of a @let after it, nested elements included, and the reads of the event handlers', () => {
      expect(errorsOf('<button (click)="pick(total)">Go</button><div>@let total = 1;</div><p title="{ total }">{ total }</p>@let double = total * 2;')).toBeUndefined();
    });

    it('reports a read evaluated before the end of the @let, its own value included, and checks its value as such a read', () => {
      expect(errorsOf('<p>{ total }</p>@let total = total + field.value;<input #field />')).toEqual([
        [readBeforeLet('total'), 'total'],
        [readBeforeLet('total'), 'total'],
        [readBefore('field'), 'field']
      ]);
    });

    it('reports a @let read by a template rendered before it, and by the track expression of a @for', () => {
      expect(errorsOf('@render row()<template row()>{ total }</template>@let total = 1;')).toEqual([[
        '"total" is read by the template rendered by @render row before its @let: render the template after the @let, or read it from an event handler', 'row'
      ]]);
      expect(errorsOf('@let total = 1;@for (item of items(); track total + item) { }')).toEqual([[
        'The track expression of a @for cannot read the @let "total": track the item, a property of it, or $index', 'total'
      ]]);
    });
  });

  it('points to the part declaring an expression whose positions in the template are unknown', () => {
    const template = '<p>{ x }</p><input #field />@for (item of items(); track item) { }';
    const ast = parse(template);
    (ast[0] as unknown as { children: InterpolationNode[] }).children[0].expression = validateExpression('field.value').node;
    (ast[2] as ForNode).trackExpression = validateExpression('field.value').node;

    expect(errorsOf(template, ast)).toEqual([
      [readBefore('field'), 'x }'],
      [readByTrack('field'), '@for (item of items(); track item) { }']
    ]);
  });
});

describe('checkVariableOrder with the nodes of an extension', () => {
  const noop = () => [];
  /**
   * An extension whose block opens a scope with an expression of its own, read where the scope starts.
   */
  const scoped = defineExtension({
    name: 'scoped',
    apiVersion: 1,
    lexer: { blocks: [{ keyword: 'scoped' }] },
    typeCheck: { scoped: noop },
    clientGenerator: { scoped: async () => undefined },
    walk: { scoped: node => ({ expressions: [], scopes: [{ nodes: node.children, variables: [{ name: 'own', role: 'the value of the @scoped' }], expressions: node.parameters.map(({ expression, span }) => ({ expression, span })) }] }) }
  });
  const registry = createRegistry([fakeExtension, scoped]);
  const errorsWith = (template: string) => checkVariableOrder(parseTemplate(template, registry), registry)?.map(({ message, cause }) => {
    const { start, end } = cause as { start: number, end: number };
    return [message, template.slice(start, end)];
  });

  it('checks the expressions of the node and the content of each scope it opens, as the ones of a block of the compiler', () => {
    expect(errorsWith('@shout (field.value) { x }<input #field />')).toEqual([[readBefore('field'), 'field']]);
    expect(errorsWith('@shout (a) { { field } <input #field /> } @other { { other } <input #other /> }')).toEqual([[readBefore('field'), 'field'], [readBefore('other'), 'other']]);
  });

  it('checks the expressions of a scope, which read the variables it declares', () => {
    expect(errorsWith('@scoped (own) { <input #field /> }')).toBeUndefined();
    expect(errorsWith('@scoped (field) { <input #field /> }')).toEqual([[readBefore('field'), 'field']]);
  });

  it('reads the variable a scope declares as declared there', () => {
    expect(errorsWith('@shout (a) { { loud } }')).toBeUndefined();
  });
});
