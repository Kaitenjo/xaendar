import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { Token } from '../../../lexer/types/token.type';
import { Parser } from '../../parser/parser';
import { ASTNodeType } from '../../types/node.enum';
import { ElementNode } from '../../types/nodes/element-node.type';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse() as ElementNode[];

describe('parseDirective', () => {
  it('parses a directive declared without bindings', () => {
    const [node] = parse('<div @@myDirective></div>');

    expect(node.directives).toEqual([{
      type: ASTNodeType.Directive,
      selector: 'myDirective',
      selectorSpan: { start: 7, end: 18 },
      attributes: [],
      events: [],
      conditionalBindings: [],
      span: { start: 7, end: 18 }
    }]);
  });

  it('parses the attributes and the events of a directive', () => {
    const [node] = parse('<div @@myDirective(display="block" visible="{visible()}" disabled (change)="onChange($event)")></div>');
    const [directive] = node.directives;

    expect(directive.selector).toBe('myDirective');
    expect(directive.attributes.map(({ name }) => name)).toEqual(['display', 'visible', 'disabled']);
    expect(directive.attributes[0].value).toBe('block');
    expect(directive.attributes[2].value).toBe('');
    expect(directive.events.map(({ name, handler }) => [name, handler])).toEqual([['change', 'onChange']]);
    expect(directive.span).toEqual({ start: 7, end: 94 });
  });

  it('keeps the directive bindings apart from the element ones', () => {
    const [node] = parse('<div class="a" @@myDirective(display="block") (click)="onClick()"></div>');

    expect(node.attributes.map(({ name }) => name)).toEqual(['class']);
    expect(node.events.map(({ name }) => name)).toEqual(['click']);
    expect(node.directives[0].attributes.map(({ name }) => name)).toEqual(['display']);
  });

  it('parses the conditional bindings of a directive', () => {
    const [node] = parse('<div @@myDirective(display="block" @if (cond()) { position="top" (change)="onChange()" @if (inner()) { label="x" } } @else { position="bottom" } @switch (mode()) { @case (1) { size="s" } })></div>');
    const [directive] = node.directives;
    const [binding, switchBinding] = directive.conditionalBindings;
    const [branch, elseBranch] = binding.branches;

    expect(node.conditionalBindings).toEqual([]);
    expect(directive.attributes.map(({ name }) => name)).toEqual(['display']);
    expect(directive.conditionalBindings.map(({ type }) => type)).toEqual([ASTNodeType.IfBinding, ASTNodeType.SwitchBinding]);
    expect(branch.attributes.map(({ name }) => name)).toEqual(['position']);
    expect(branch.events.map(({ name }) => name)).toEqual(['change']);
    expect(branch.directives).toEqual([]);
    expect(branch.conditionalBindings[0].branches[0].attributes.map(({ name }) => name)).toEqual(['label']);
    expect(elseBranch.condition).toBeNull();
    expect(elseBranch.attributes.map(({ name }) => name)).toEqual(['position']);
    expect(switchBinding.branches[0].attributes.map(({ name }) => name)).toEqual(['size']);
  });

  it('throws on an unexpected token inside the directive', () => {
    const tokens: Token[] = [
      { type: TokenType.TAG_OPEN_NAME, parts: ['div'], span: { start: 0, end: 4 } },
      { type: TokenType.DIRECTIVE, parts: ['myDirective'], span: { start: 5, end: 19 } },
      { type: TokenType.TEXT, parts: ['x'], span: { start: 19, end: 20 } }
    ];
    expect(() => new Parser('', tokens).parse()).toThrow('Unexpected token in directive');
  });

  it.each([
    ['@else', '<div @@dir(@else { x="2" })></div>', 'must follow the block of an @if or of an @else if'],
    ['@else if', '<div @@dir(x="1" @else if (b) { x="2" })></div>', 'must follow the block of an @if or of an @else if'],
    ['@else', '<div @@dir(@if (a) { x="1" } y="2" @else { x="2" })></div>', 'must follow the block of an @if or of an @else if'],
    ['@case', '<div @@dir(@case (1) { x="2" })></div>', 'must be written inside the braces of a @switch'],
    ['@default', '<div @@dir(@default { x="2" })></div>', 'must be written inside the braces of a @switch']
  ])('rejects %s among the arguments, going on with no conditional binding, on the keyword', (keyword, template, reason) => {
    const start = template.lastIndexOf(keyword);

    expect(() => parse(template)).toThrow(expect.objectContaining({ detail: `${keyword} ${reason}`, span: { start, end: start + keyword.length + 1 } }));
  });
});

describe('parseDirective type arguments', () => {
  it('parses the type arguments of a directive, with their span', () => {
    const [node] = parse('<div @@list<string, Map<string, number>>(items="x")></div>');
    const [directive] = node.directives;

    expect(directive.selector).toBe('list');
    expect(directive.selectorSpan).toEqual({ start: 7, end: 11 });
    expect(directive.typeArguments).toEqual([
      { text: 'string', span: { start: 12, end: 18 } },
      { text: 'Map<string, number>', span: { start: 20, end: 39 } }
    ]);
    expect(directive.attributes.map(({ name }) => name)).toEqual(['items']);
  });

  it('parses a directive declaring type arguments without bindings', () => {
    const [node] = parse('<div @@list<string>></div>');

    expect(node.directives[0].typeArguments).toEqual([{ text: 'string', span: { start: 12, end: 18 } }]);
  });

  it('leaves the type arguments out of a directive that declares none', () => {
    const [node] = parse('<div @@list(items="x")></div>');

    expect(node.directives[0]).not.toHaveProperty('typeArguments');
  });
});
