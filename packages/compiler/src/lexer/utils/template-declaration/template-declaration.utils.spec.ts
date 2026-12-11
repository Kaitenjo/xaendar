import { describe, expect, it } from 'vitest';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { TokenType } from '../../types/token-type.enum';
import type { Token } from '../../types/token.type';
import { expectsTemplateDeclaration } from './template-declaration.utils';

const openTag = (tagName: string): Token => ({ type: TokenType.TAG_OPEN_NAME, parts: [tagName], span: { start: 0, end: 0 } });

describe('expectsTemplateDeclaration', () => {
  it('expects the declaration in a <template> declaring none yet, before a name followed by its parameters', () => {
    expect(expectsTemplateDeclaration([openTag('div'), openTag('template')], new LexerCursor('row(item: Item)>'))).toBe(true);
  });

  it.each([
    ['an attribute with a value', 'id="row">'],
    ['a boolean attribute', 'row>'],
    ['a name followed by a space', 'row (item)>']
  ])('expects no declaration in a <template> before %s, an attribute of a standard <template>', (_description, input) => {
    expect(expectsTemplateDeclaration([openTag('template')], new LexerCursor(input))).toBe(false);
  });

  it('expects no declaration once the <template> declares one', () => {
    expect(expectsTemplateDeclaration([openTag('template'), { type: TokenType.TEMPLATE_DECLARATION, parts: ['row', ''], span: { start: 0, end: 0 } }], new LexerCursor('other()>'))).toBe(false);
  });

  it('reads only the tokens emitted since its last call on the same list, which the lexer only appends to', () => {
    const tokens: Token[] = [openTag('template')];
    const declaration = () => expectsTemplateDeclaration(tokens, new LexerCursor('row()>'));

    expect(declaration()).toBe(true);
    tokens.push({ type: TokenType.ATTRIBUTE, parts: ['id'], span: { start: 0, end: 0 } });
    expect(declaration()).toBe(true);
    tokens.push({ type: TokenType.TEMPLATE_DECLARATION, parts: ['row', ''], span: { start: 0, end: 0 } });
    expect(declaration()).toBe(false);
    tokens.push(openTag('div'), openTag('template'));
    expect(declaration()).toBe(true);
    tokens.length = 1;
    tokens.push(openTag('div'));
    tokens.length = 1;
    expect(declaration()).toBe(true);
  });

  it.each([
    ['another element', [openTag('template'), { type: TokenType.TEXT, parts: ['a'] }, openTag('input')]],
    ['no opening tag', []]
  ])('expects no declaration in %s', (_description, tokens) => {
    expect(expectsTemplateDeclaration(tokens as Token[], new LexerCursor('row()>'))).toBe(false);
  });

  it.each([
    ['città(x)>', true],
    ['è()>', true],
    ['\u{1D4B3}x()>', true],
    ['$à_1()>', true],
    ['1à()>', false],
    ['è-a()>', false],
    ['a€()>', false],
    ['\u00A0a()>', false]
  ])('reads the name of the declaration as an identifier of JavaScript: %j', (source, expected) => {
    expect(expectsTemplateDeclaration([openTag('template')], new LexerCursor(source))).toBe(expected);
  });
});
