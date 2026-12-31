import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { Token } from '../../../lexer/types/token.type';
import type { Span } from '../../../types/span.type';
import { Parser } from '../../parser/parser';
import { ASTNodeType } from '../../types/node.enum';
import { ForNode } from '../../types/nodes/for-node.type';
import { getTemplateSpan } from '../../utils/template-span/template-span.utils';
import { parseForExpression } from './parse-for.state';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse();

describe('parseForControlFlow', () => {
  it('parses a for block with children', () => {
    const [node] = parse('@for (item of items; track item.id) { <li></li> }') as ForNode[];
    expect(node.type).toBe(ASTNodeType.For);
    expect(node.itemAlias).toBe('item');
    expect(node.children).toHaveLength(1);
  });

  it('throws when the condition is missing', () => {
    const tokens: Token[] = [{ type: TokenType.FOR, span: { start: 0, end: 3 } }];
    expect(() => new Parser('', tokens).parse()).toThrow('Expected CONDITION after FOR, got EOF');
  });

  it('parses a @for without @empty, its empty null', () => {
    const [node] = parse('@for (item of items; track item) { <li></li> }') as ForNode[];
    expect(node.empty).toBeNull();
  });

  it('parses the @empty following the block, the span of the @for reaching its end', () => {
    const template = '@for (item of items; track item) { <li></li> } @empty { <p>None</p> } <i></i>';
    const [node] = parse(template) as ForNode[];
    const end = template.indexOf(' <i>');
    expect(node.empty).toMatchObject({ type: ASTNodeType.Empty, span: { start: template.indexOf('@empty'), end } });
    expect(node.empty!.children.map(({ type }) => type)).toContain(ASTNodeType.Element);
    expect(node.span).toEqual({ start: 0, end });
  });

  it('throws for an @empty declaring parameters, pointing to them', () => {
    const template = '@for (item of items; track item) { } @empty (x) { }';
    expect(() => parse(template)).toThrow('@empty takes no parameters: it is rendered while the @for has no items');
    expect(() => parse(template)).toThrow(expect.objectContaining({ span: { start: template.indexOf('x)'), end: template.indexOf('x)') + 1 } }));
  });

  it.each([
    ['at the top of the template', '@empty { <p>None</p> }'],
    ['after an @if', '@if (a) { } @empty { }']
  ])('throws for an @empty not following a @for, %s', (_description, template) => {
    expect(() => parse(template)).toThrow('@empty must follow the block of a @for');
  });
});

describe('parseForExpression', () => {
  it('parses item, iterable and track expressions', () => {
    const result = parseForExpression('item of items; track item.id');
    expect(result.itemAlias).toBe('item');
    expect(result.iterableSource).toBe('items');
    expect(result.trackSource).toBe('item.id');
    expect(result.implicitAliases.size).toBe(0);
  });

  it('parses an iterable without item alias', () => {
    const result = parseForExpression('10; track $index');
    expect(result.itemAlias).toBeUndefined();
    expect(result.iterableSource).toBe('10');
    expect(result.trackSource).toBe('$index');
  });

  it.each(['numbers', 'numbers()', 'count() * 2'])('parses the iterable %s without item alias', source => {
    const result = parseForExpression(`${source}; track $index`);
    expect(result.itemAlias).toBeUndefined();
    expect(result.iterableSource).toBe(source);
  });

  it('parses a numeric iterable with item alias', () => {
    const result = parseForExpression('n of 5; track n()');
    expect(result.itemAlias).toBe('n');
    expect(result.iterableSource).toBe('5');
  });

  it('parses implicit variable aliases', () => {
    const result = parseForExpression('item of items; track item.id; i = $index, l = $last');
    expect([...result.implicitAliases]).toEqual([['$index', 'i'], ['$last', 'l']]);
  });

  it.each([
    ['the item alias', 'item of items', 'item'],
    ['the item alias with an empty track section', 'item of items; ; i = $index', 'item'],
    ['$index without item alias', '10', '$index'],
    ['$index without item alias, whatever its alias', '10; ; i = $index', '$index']
  ])('defaults the track expression to the value of %s', (_name, source, trackSource) => {
    const result = parseForExpression(source);
    expect(result.trackSource).toBe(trackSource);
    expect(result.trackExpression.getText()).toBe(trackSource);
  });

  it.each([
    ['the item', 'item of items; track item', 'item'],
    ['an implicit variable', 'item of items; track $first', '$first'],
    ['the alias of an implicit variable', 'item of items; track position; position = $index', 'position']
  ])('accepts a track expression reading %s, a value', (_name, source, name) => {
    expect(parseForExpression(source).trackSource).toBe(name);
  });

  it('accepts a track expression reading a name that is not a variable of the loop', () => {
    expect(parseForExpression('item of items; track key').trackSource).toBe('key');
  });

  it('ignores a trailing separator', () => {
    expect(parseForExpression('item of items; track item.id;').trackSource).toBe('item.id');
  });

  it('does not split on separators inside strings or brackets', () => {
    expect(parseForExpression('item of fn(";", "a;b"); track item').iterableSource).toBe('fn(";", "a;b")');
    // A `;` inside brackets is never valid JS: the whole section reaches the validation of the iterable
    expect(() => parseForExpression('item of fn([1; 2]); track item')).toThrow('\'fn([1; 2])\' must be a single expression');
  });

  it('handles escaped quotes inside strings', () => {
    const result = parseForExpression(String.raw`item of ['a\';b']; track item`);
    expect(result.iterableSource).toBe(String.raw`['a\';b']`);
  });

  it('handles braces and closing brackets', () => {
    const result = parseForExpression('item of {a: 1}.list; track item');
    expect(result.iterableSource).toBe('{a: 1}.list');
  });

  it.each([
    ['an empty expression', '  ', '@for requires at least'],
    ['a missing "of" keyword', 'item items; track item', '\'item items\' must be a single expression, got \'items\' after \'item\'.'],
    ['an iterable followed by other tokens', 'item of items items; track item', '\'items items\' must be a single expression'],
    ['an invalid item alias', '1x of items; track x()', '\'1x\' is not a valid item alias.'],
    ['an alias that is not an identifier', '// of items; track x()', 'is not a valid item alias'],
    ['an item named as a word reserved in strict mode', 'package of items; track package.id', '\'package\' is reserved in templates: give the item another name.'],
    ['an item named as the component of the type-check', 'root of items; track root', '\'root\' is reserved in templates: give the item another name.'],
    ['an alias named as a word reserved in strict mode', 'item of items; track item; static = $index', '\'static\' is reserved in templates: give the alias of $index another name.'],
    ['a second section without track', 'item of items; foo', 'must start with "track"'],
    ['an alias declaration without "="', 'item of items; track item; $index', 'Invalid alias declaration \'$index\'. Expected \'alias = $implicit\', e.g. \'i = $index\'.'],
    ['an unknown implicit variable', 'item of items; track item; f = $foo', 'is not a known implicit variable'],
    ['an empty alias identifier', 'item of items; track item; = $index', 'is not a valid alias identifier'],
    ['an invalid alias identifier', 'item of items; track item; 1a = $index', 'is not a valid alias identifier'],
    ['a duplicated implicit alias', 'item of items; track item; a = $index, b = $index', 'is already aliased'],
    ['an alias in a fourth section', 'item of items; track item; i = $index; c = $count', '@for has at most three sections, separated by ";": write its aliases in the third one, separated by ",", e.g. \'i = $index, c = $count\'.'],
    ['any text in a fourth section', 'item of items; track item; i = $index; anything', '@for has at most three sections']
  ])('throws for %s', (_name, source, message) => {
    expect(() => parseForExpression(source)).toThrow(message);
  });

  it.each([
    ['the item and an alias', 'item of items; track item; item = $index', 'item', 'the item of the @for', 'the alias of $index', 'item'],
    ['two aliases', 'item of items; track item; i = $index, i = $count', 'i', 'the alias of $index', 'the alias of $count', 'i'],
    ['an alias and an implicit variable', 'item of items; track item; $count = $index', '$count', 'the alias of $index', 'the implicit variable $count of the @for', '$count'],
    ['the item and an implicit variable', '$index of items; track $index', '$index', 'the item of the @for', 'the implicit variable $index of the @for', '$index of'],
    ['the item and an implicit variable that has an alias', '$index of items; track $index; i = $index', '$index', 'the item of the @for', 'the implicit variable $index of the @for', '$index of'],
    ['an alias and an implicit variable that has an alias', 'item of items; track item; $count = $index, c = $count', '$count', 'the alias of $index', 'the implicit variable $count of the @for', '$count =']
  ])('rejects %s sharing a name, on the name written last', (_description, source, name, first, second, located) => {
    const start = 10 + source.lastIndexOf(located);
    let error: Error | undefined;
    try {
      parseForExpression(source, 10);
    } catch (thrown) {
      error = thrown as Error;
    }

    expect(error?.message).toBe(`'${name}' is declared twice in the same scope, as ${first} and as ${second}: give one of them another name.`);
    expect(error?.cause).toEqual({ start, end: start + name.length });
  });

  it('reads the item alias, its of and the track keyword separated by tabs and line breaks too', () => {
    const result = parseForExpression('item\n  of\titems();\ntrack\n  item.id', 10);

    expect(result.itemAlias).toBe('item');
    expect(result.iterableSource).toBe('items()');
    expect(result.trackSource).toBe('item.id');
    expect(result.itemAliasSpan).toEqual({ start: 10, end: 14 });
  });

  it('reads an of inside the iterable of a @for without item alias as part of it', () => {
    const result = parseForExpression('range("a of b"); track $index');

    expect(result.itemAlias).toBeUndefined();
    expect(result.iterableSource).toBe('range("a of b")');
  });

  it('locates the item alias, the iterable, the track expression and the aliases in the template', () => {
    const template = '@for ( item  of  items() ;  track item.id ;  i = $index ,  odd = $odd ) { x }';
    const [node] = parse(template) as ForNode[];
    const textOf = (template: string, span: Span | undefined) => span && template.slice(span.start, span.end);

    expect(textOf(template, node.itemAliasSpan)).toBe('item');
    expect(textOf(template, getTemplateSpan(node.iterableExpression))).toBe('items()');
    expect(textOf(template, getTemplateSpan(node.trackExpression))).toBe('item.id');
    expect(textOf(template, node.implicitAliasSpans.get('$index'))).toBe('i');
    expect(textOf(template, node.implicitAliasSpans.get('$odd'))).toBe('odd');
  });

  it('gives no span to the default track expression and to a missing item alias', () => {
    const [node] = parse('@for (10) { x }') as ForNode[];

    expect(node.itemAliasSpan).toBeUndefined();
    expect(getTemplateSpan(node.trackExpression)).toBeUndefined();
  });
});
