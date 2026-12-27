import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../parser/parser';
import { ASTNodeType } from '../../types/node.enum';
import { ElementNode } from '../../types/nodes/element-node.type';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse() as ElementNode[];

describe('parseStylingBinding', () => {
  it('parses a class toggled on an element apart from its attributes', () => {
    const [node] = parse('<div class="a" class.is-active="{active()}"></div>');

    expect(node.attributes.map(({ name }) => name)).toEqual(['class']);
    expect(node.classBindings).toEqual([{
      type: ASTNodeType.ClassBinding,
      className: 'is-active',
      nameSpan: { start: 15, end: 30 },
      value: expect.objectContaining({ type: ASTNodeType.Interpolation }),
      span: { start: 15, end: 43 }
    }]);
  });

  it('parses the classes toggled in the branches of a conditional binding', () => {
    const [node] = parse('<div @if (a()) { class.on="{b()}" } @else { class.off="{1}" title="x" }></div>');
    const [ifBranch, elseBranch] = node.conditionalBindings[0].branches;

    expect(node.classBindings).toEqual([]);
    expect(ifBranch.classBindings.map(({ className }) => className)).toEqual(['on']);
    expect(elseBranch.classBindings.map(({ className }) => className)).toEqual(['off']);
    expect(elseBranch.attributes.map(({ name }) => name)).toEqual(['title']);
  });

  it.each(['w-1/2', 'bg-black/50', 'text-[12px]', '[&>p]:mt-4', 'md:w-[calc(100%-1rem)]', 'data-[state=open]:flex', "before:content-['x']", 'bg-(--accent)/50', '@md:flex', 'a[b]'])('parses the class %s of Tailwind', className => {
    const template = `<div class.${className}="{on()}" @if (a()) { class.${className}-x="{on()}" } />`;
    const [node] = parse(template);

    expect(node.classBindings).toEqual([expect.objectContaining({ className, nameSpan: { start: 5, end: 11 + className.length } })]);
    expect(node.conditionalBindings[0].branches[0].classBindings[0].className).toBe(`${className}-x`);
  });

  it.each([
    ['an empty class name', '<div class.="{c}"></div>'],
    ['a class name with a bracket it does not close', '<div class.w-[12px="{c}"></div>'],
    ['a class name closing a bracket it does not open', '<div class.a]b="{c}"></div>']
  ])('rejects %s', (_name, template) => {
    expect(() => parse(template)).toThrow('names no class: write class. followed by the name of the class, e.g. class.active="{ expression }"');
  });

  it.each([
    ['a class binding', '<div [class.active]="{c}"></div>', '"[class.active]" is not a binding: brackets declare only a two-way binding, [(name)]="signal": write class.active="{ expression }"'],
    ['a style binding', '<div [style.width.px]="{c}"></div>', 'write style.width.px="{ expression }"'],
    ['an attribute', '<div [attr.color]="{c}"></div>', 'write attr.color="{ expression }"'],
    ['an unclosed bracket', '<div [class.a="{c}"></div>', '"[class.a" is not a binding: brackets declare only a two-way binding, [(name)]="signal": write class.a="{ expression }"'],
    ['a binding in a branch', '<div @if (a()) { [title]="{c}" }></div>', 'write title="{ expression }"'],
    ['a binding in a directive', '<div @@tint([title]="{c}")></div>', 'write title="{ expression }"']
  ])('rejects %s in brackets', (_name, template, message) => {
    expect(() => parse(template)).toThrow(message);
  });

  it('parses the style properties set on an element, in kebab-case or camelCase, with their unit, and the custom properties', () => {
    const [node] = parse('<div style.color="{c()}" style.backgroundColor="{b}" style.width.px="{w}" style.height.%="{h}" style.--accent="{a}" @if (x) { style.top.em="{t}" }></div>');

    expect(node.styleBindings.map(({ property, unit }) => [property, unit])).toEqual([['color', undefined], ['background-color', undefined], ['width', 'px'], ['height', '%'], ['--accent', undefined]]);
    expect(node.styleBindings[0]).toMatchObject({ type: ASTNodeType.StyleBinding, nameSpan: { start: 5, end: 16 } });
    expect(node.conditionalBindings[0].branches[0].styleBindings.map(({ property, unit }) => [property, unit])).toEqual([['top', 'em']]);
    expect(node.classBindings).toEqual([]);
  });

  it('parses a vendor-prefixed style property written in kebab-case or in camelCase, its prefix starting with a hyphen', () => {
    const [node] = parse('<div style.-webkit-line-clamp="{c}" style.webkitBoxOrient="{o}" style.MozTabSize.px="{t}"></div>');

    expect(node.styleBindings.map(({ property, unit }) => [property, unit])).toEqual([['-webkit-line-clamp', undefined], ['-webkit-box-orient', undefined], ['-moz-tab-size', 'px']]);
  });

  it('keeps class and style without a name as attributes', () => {
    const [node] = parse('<div class="a" style="color: red"></div>');

    expect(node.attributes.map(({ name }) => name)).toEqual(['class', 'style']);
    expect(node.classBindings).toEqual([]);
    expect(node.styleBindings).toEqual([]);
  });

  it.each([
    ['nothing', '<div style.="{c}"></div>'],
    ['an empty custom property', '<div style.--="{c}"></div>'],
    ['a name with digits', '<div style.1x="{c}"></div>'],
    ['a unit in uppercase', '<div style.width.PX="{c}"></div>'],
    ['more than one unit', '<div style.width.px.em="{c}"></div>']
  ])('rejects a style property named by %s', (_name, template) => {
    expect(() => parse(template)).toThrow('does not name a style property: write it in kebab-case or in camelCase, followed by its unit if any, e.g. style.width.px, or a custom property, e.g. style.--accent');
  });

  it('rejects a unit CSS does not have', () => {
    expect(() => parse('<div style.width.foo="{c}"></div>')).toThrow('style.width.foo sets width in "foo", which is not a unit of CSS: write one of them, e.g. px, rem, %, vh');
  });

  it('rejects a style property set by a static value', () => {
    expect(() => parse('<div style.color="red"></div>')).toThrow('style.color sets the style property by the value of an expression: style.color="{expression}"');
  });

  it.each([
    ['in a conditional binding of a directive', '<div @@tint(@if (a()) { style.color="{a}" })></div>'],
    ['in the parentheses of a directive', '<div @@tint(style.color="{a}")></div>']
  ])('rejects a style property set %s', (_name, template) => {
    expect(() => parse(template)).toThrow('style.color cannot be bound inside a directive: bind it on the element');
  });

  it.each([
    ['twice on the element', '<div style.width.px="{a}" style.width.%="{b}"></div>'],
    ['on the element and in a conditional binding', '<div style.color="{a}" @if (x) { style.color="{b}" }></div>']
  ])('rejects a style property set %s', (_name, template) => {
    expect(() => parse(template)).toThrow(/Style property "(width|color)" is bound more than once on <div>/);
  });

  it('accepts the branches of a conditional binding setting the same style property', () => {
    expect(() => parse('<div @if (x) { style.color="{a}" } @else { style.color="{b}" }></div>')).not.toThrow();
  });

  it.each([
    ['a static value', '<div class.on="true"></div>'],
    ['no value', '<div class.on></div>'],
    ['no value in a conditional binding', '<div @if (a()) { class.on }></div>']
  ])('rejects a class toggled by %s', (_name, template) => {
    expect(() => parse(template)).toThrow('class.on toggles the class by the value of an expression: class.on="{expression}"');
  });

  it.each([
    ['in the parentheses of a directive', '<div @@tint(class.on="{a}")></div>'],
    ['in a conditional binding of a directive', '<div @@tint(@if (a()) { class.on="{a}" })></div>'],
    ['in a nested conditional binding of a directive', '<div @@tint(@if (a()) { @switch (b()) { @case (1) { class.on="{a}" } } })></div>'],
    ['in the parentheses of a structural directive', '<div *visible(class.on="{a}")></div>']
  ])('rejects a class toggled %s', (_name, template) => {
    expect(() => parse(template)).toThrow('class.on cannot be bound inside a directive: bind it on the element');
  });

  it('parses a part toggled on an element apart from its attributes, and in the branches of a conditional binding', () => {
    const [node] = parse('<button part="tab" part.selected="{on()}" @if (a()) { part.first="{1}" }></button>');

    expect(node.attributes.map(({ name }) => name)).toEqual(['part']);
    expect(node.partBindings).toEqual([{
      type: ASTNodeType.PartBinding,
      partName: 'selected',
      nameSpan: { start: 19, end: 32 },
      value: expect.objectContaining({ type: ASTNodeType.Interpolation }),
      span: { start: 19, end: 41 }
    }]);
    expect(node.conditionalBindings[0].branches[0].partBindings.map(({ partName }) => partName)).toEqual(['first']);
    expect(node.classBindings).toEqual([]);
  });

  it.each([
    ['an empty part name', '<div part.="{c}"></div>'],
    ['a name with a colon', '<div part.a:b="{c}"></div>'],
    ['a name with a comma', '<div part.a,b="{c}"></div>']
  ])('rejects %s', (_name, template) => {
    expect(() => parse(template)).toThrow('names no part: write part. followed by one name, without whitespace, comma nor colon, e.g. part.selected="{ expression }"');
  });

  it('rejects a part toggled by a static value, twice, or inside a directive', () => {
    expect(() => parse('<div part.on="true"></div>')).toThrow('part.on exposes the part by the value of an expression: part.on="{expression}"');
    expect(() => parse('<div part.on="{a}" @if (x) { part.on="{b}" }></div>')).toThrow('Part "on" is bound more than once on <div>');
    expect(() => parse('<div @@tint(part.on="{a}")></div>')).toThrow('part.on cannot be bound inside a directive: bind it on the element');
    expect(() => parse('<div @@tint(@if (a()) { part.on="{a}" })></div>')).toThrow('part.on cannot be bound inside a directive: bind it on the element');
    expect(() => parse('<div attr.part="x"></div>')).toThrow('attr.part cannot be written: part is merged with the directives and the component writing it');
    expect(() => parse('<template row() part.on="{a}"></template>')).toThrow('A <template> declares only its name, its parameters and static attributes');
    expect(() => parse('<template><div part.on="{a}"></div></template>')).toThrow('<div> is in the content of a <template>, static HTML');
  });

  it('accepts the branches of a conditional binding toggling the same part', () => {
    expect(() => parse('<div @if (x) { part.on="{a}" } @else { part.on="{b}" }></div>')).not.toThrow();
  });

  it('accepts directives binding only their properties, conditionally or not', () => {
    const [node] = parse('<div @@tint(color="red" @if (a()) { size="{b}" } @else { } @switch (c()) { @default { } }) *visible(when="{d}")></div>');

    expect(node.directives[0].attributes.map(({ name }) => name)).toEqual(['color']);
    expect(node.structuralDirectives[0].attributes.map(({ name }) => name)).toEqual(['when']);
  });
});
