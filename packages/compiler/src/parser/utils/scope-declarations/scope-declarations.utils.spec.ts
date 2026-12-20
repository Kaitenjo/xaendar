import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../parser/parser';
import type { ElementNode } from '../../types/nodes/element-node.type';
import { isStructuralElement, visitScopeDeclarations } from './scope-declarations.utils';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse();

/**
 * Returns the element refs a scope declares, with the tag name and the namespace of the element declaring them.
 */
const declarationsOf = (template: string, namespace: Parameters<typeof visitScopeDeclarations>[1] = 'html') => {
  const declarations = new Array<[name: string, tagName: string, namespace: string]>();
  visitScopeDeclarations(parse(template), namespace, {
    ref: (element, ref, elementNamespace) => declarations.push([ref.name, element.tagName, elementNamespace])
  });

  return declarations;
};

describe('visitScopeDeclarations', () => {
  it('visits the element refs of the elements of the scope, however deeply nested, in the order they are declared', () => {
    expect(declarationsOf('<form #form><label>Name <input #name /></label><button #submit /></form><p>{ name.value }</p>')).toEqual([
      ['form', 'form', 'html'],
      ['name', 'input', 'html'],
      ['submit', 'button', 'html']
    ]);
  });

  it('leaves out the declarations of the scopes opened by control-flow blocks and by elements a structural directive is applied to', () => {
    const template = [
      '@if (open()) { <input #inBranch /> }',
      '@for (item of items(); track item) { <input #inRow /> }',
      '@switch (mode()) { @case (1) { <input #inCase /> } }',
      '<div *visible><input #inStructural /></div>',
      '<div @if (cond()) { *visible }><input #inConditionallyStructural /></div>',
      '<div @if (cond()) { title="a" }><input #inElement /></div>'
    ].join('\n');

    expect(declarationsOf(template).map(([name]) => name)).toEqual(['inElement']);
  });

  it('gives each element the namespace it is created in', () => {
    expect(declarationsOf('<svg #chart><circle #dot /><foreignObject #embed><div #box /></foreignObject></svg><math #formula><mi #symbol /></math>')).toEqual([
      ['chart', 'svg', 'svg'],
      ['dot', 'circle', 'svg'],
      ['embed', 'foreignObject', 'svg'],
      ['box', 'div', 'html'],
      ['formula', 'math', 'mathml'],
      ['symbol', 'mi', 'mathml']
    ]);
  });

  it('starts from the namespace of the scope', () => {
    expect(declarationsOf('<circle #dot />', 'svg')).toEqual([['dot', 'circle', 'svg']]);
  });

  it('visits nothing without a callback', () => {
    expect(() => visitScopeDeclarations(parse('<input #name /><template row() />'), 'html', {})).not.toThrow();
  });

  it('visits the templates of the scope with the namespace of their content, but not the declarations of their content', () => {
    const templates = new Array<[name: string, namespace: string]>();
    const variables = new Array<string>();
    visitScopeDeclarations(parse('<template row(item: Item)><input #inRow /><template inner() /></template><svg><template dot() /></svg>'), 'html', {
      ref: (_element, { name }) => variables.push(name),
      template: ({ declaration: { name } }, namespace) => templates.push([name, namespace])
    });

    expect(templates).toEqual([['row', 'html'], ['dot', 'svg']]);
    expect(variables).toEqual([]);
  });

  it('visits the @let of the scope, however deeply nested, together with the other declarations in the order they are written', () => {
    const names = new Array<string>();
    const template = '@let first = 1;<div><input #name />@let second = 2;</div><template row() />@if (open()) { @let inBranch = 3; }';
    visitScopeDeclarations(parse(template), 'html', {
      ref: (_element, { name }) => names.push(name),
      template: ({ declaration: { name } }) => names.push(name),
      let: ({ name }) => names.push(name)
    });

    expect(names).toEqual(['first', 'name', 'second', 'row']);
  });
});

describe('isStructuralElement', () => {
  it.each([
    ['directly', '<div *visible></div>', true],
    ['by a conditional binding', '<div @if (cond()) { title="a" } @else { *visible }></div>', true],
    ['by a nested conditional binding', '<div @switch (mode()) { @case (1) { @if (cond()) { *visible } } }></div>', true],
    ['by no binding', '<div @if (cond()) { title="a" @@tint }></div>', false]
  ])('tells whether a structural directive is applied to an element %s', (_description, template, expected) => {
    expect(isStructuralElement(parse(template)[0] as ElementNode)).toBe(expected);
  });

  describe('assertUniqueDeclarations', () => {
    it.each([
      ['two @let', '@let qq = 1; @let qq = 2;', 'qq', 'a @let', 'a @let'],
      ['two element refs, one inside an element', '<p #qq></p><div><b #qq></b></div>', 'qq', 'an element ref', 'an element ref'],
      ['an element ref and a @let', '<div><p #qq></p></div> @let qq = 1;', 'qq', 'an element ref', 'a @let'],
      ['a @let and a template', '@let qq = 1; <template qq()></template>', 'qq', 'a @let', 'a template'],
      ['a template and an element ref', '<template qq()></template><p #qq></p>', 'qq', 'a template', 'an element ref'],
      ['a parameter of a template and an element ref in its content', '<template row(qq: string)> <p #qq></p> </template>', 'qq', 'a parameter of the template', 'an element ref'],
      ['the item of a @for and a @let in its body', '@for (item of items; track item) { @let item = 1; }', 'item', 'the item of the @for', 'a @let'],
      ['an alias of a @for and an element ref in its body', '@for (item of items; track item; i = $index) { <p #i></p> }', 'i', 'the alias of $index', 'an element ref'],
      ['an implicit variable of a @for and an element ref in its body', '@for (item of items; track item) { <p #$count></p> }', '$count', 'the implicit variable $count of the @for', 'an element ref'],
      ['the error of a @catch and a @let in it', '@try { x } @catch (err) { @let err = 1; }', 'err', 'the error of @catch', 'a @let'],
      ['the error of an @error and an element ref in it', '@defer { x } @error (err) { <p #err></p> }', 'err', 'the error of @error', 'an element ref'],
      ['two @let in a branch of an @if', '@if (x) { } @else if (y) { } @else { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in a @case', '@switch (x) { @case (1) { @let qq = 1; @let qq = 2; } }', 'qq', 'a @let', 'a @let'],
      ['two @let in an @empty', '@for (item of items; track item) { } @empty { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in a @hydrate', '@hydrate (never) { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in a @client', '@client { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in the @placeholder of a @client', '@client { x } @placeholder { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in a @try', '@try { @let qq = 1; @let qq = 2; } @catch { x }', 'qq', 'a @let', 'a @let'],
      ['two @let in a @defer', '@defer { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in the @placeholder of a @defer', '@defer { x } @placeholder { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in the @loading of a @defer', '@defer { x } @loading { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in an @await', '@await (a) { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['two @let in the @loading of an @await', '@await (a) { x } @loading { @let qq = 1; @let qq = 2; }', 'qq', 'a @let', 'a @let'],
      ['the error of the @error of an @await and a @let in it', '@await (a) { x } @error (err) { @let err = 1; }', 'err', 'the error of @error', 'a @let'],
      ['two element refs in the content of an element a structural directive is applied to', '<div *shown><p #qq></p><b #qq></b></div>', 'qq', 'an element ref', 'an element ref'],
      ['two @let in a block inside an element', '<div>@if (x) { @let qq = 1; <p>@let qq = 2;</p> }</div>', 'qq', 'a @let', 'a @let']
    ])('rejects %s in one scope, on the second one', (_description, template, name, first, second) => {
      const start = template.lastIndexOf(name);

      expect(() => parse(template)).toThrow(expect.objectContaining({
        detail: `'${name}' is declared twice in the same scope, as ${first} and as ${second}: give one of them another name.`,
        span: { start, end: start + name.length }
      }));
    });

    it.each([
      ['a name declared again in a nested scope', '@let qq = 1; @if (x) { @let qq = 2; } <div *shown><p #qq></p></div>'],
      ['a variable of a @for declared again in a block of its body, or after it', '@for (item of items; track item; i = $index) { @if (x) { @let item = 1; <p #i></p> } } <p #i></p>'],
      ['a name of the body of a @for declared again in its @empty, which does not declare the variables of the @for', '@for (item of items; track item) { @let qq = 1; } @empty { @let item = 1; @let qq = 2; }'],
      ['a name of a @try declared again as the error of its @catch', '@try { @let err = 1; } @catch (err) { x } @try { x } @catch { @let err = 1; }'],
      ['a name of a @defer declared again as the error of its @error', '@defer { @let err = 1; } @error (err) { x } @defer { x } @error { @let err = 1; }'],
      ['templates sharing a name, as the columns given to a table', '<a-table><template column()></template><template column()></template></a-table>'],
      ['a parameter of a template declared again outside of it', '<template row(qq: string)></template> @let qq = 1;']
    ])('accepts %s', (_description, template) => {
      expect(() => parse(template)).not.toThrow();
    });
  });
});
