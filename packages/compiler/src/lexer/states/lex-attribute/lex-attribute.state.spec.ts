import { describe, expect, it } from 'vitest';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { lexAttribute } from './lex-attribute.state';

const context: LexerTransitionFunctionContext = { history: [], tokens: [] };
const conditionalBindingContext: LexerTransitionFunctionContext = {
  history: [LexerState.TAG_OPEN_NAME, LexerState.FLOW_CONTROL_BLOCK],
  tokens: []
};
const directiveContext: LexerTransitionFunctionContext = {
  history: [LexerState.TAG_OPEN_NAME, LexerState.DIRECTIVE],
  tokens: []
};

describe('lexAttribute', () => {
  it('emits a value-less attribute terminated by a space', () => {
    const cursor = new LexerCursor('disabled class="x">');
    expect(lexAttribute(cursor, context)).toEqual({
      state: LexerState.TAG_BODY,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['disabled'] }]
    });
  });

  it.each([
    ['a tab', '\t'],
    ['a line feed', '\n'],
    ['a carriage return', '\r']
  ])('emits a value-less attribute terminated by %s, consuming it', (_description, whitespace) => {
    const cursor = new LexerCursor(`disabled${whitespace}class="x">`);
    expect(lexAttribute(cursor, context)).toEqual({
      state: LexerState.TAG_BODY,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['disabled'] }]
    });
    expect(cursor.peek()).toBe('c'.charCodeAt(0));
  });

  it('emits a value-less attribute terminated directly by >', () => {
    const cursor = new LexerCursor('disabled>');
    expect(lexAttribute(cursor, context)).toEqual({
      state: LexerState.TAG_BODY,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['disabled'] }]
    });
  });

  it('emits a value-less attribute terminated by /', () => {
    const cursor = new LexerCursor('disabled/>');
    expect(lexAttribute(cursor, context)).toEqual({
      state: LexerState.TAG_BODY,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['disabled'] }]
    });
  });

  it('transitions to CONDITIONAL_BINDING_BODY when nested inside a conditional binding (space terminator)', () => {
    const cursor = new LexerCursor('disabled ');
    expect(lexAttribute(cursor, conditionalBindingContext).state).toBe(LexerState.CONDITIONAL_BINDING_BODY);
  });

  it('transitions to CONDITIONAL_BINDING_BODY when nested inside a conditional binding (> terminator)', () => {
    const cursor = new LexerCursor('disabled>');
    expect(lexAttribute(cursor, conditionalBindingContext).state).toBe(LexerState.CONDITIONAL_BINDING_BODY);
  });

  it('transitions to DIRECTIVE_BODY when nested inside a directive', () => {
    const cursor = new LexerCursor('disabled ');
    expect(lexAttribute(cursor, directiveContext).state).toBe(LexerState.DIRECTIVE_BODY);
  });

  it('stops before the } closing a block of a conditional binding', () => {
    const cursor = new LexerCursor('disabled}');
    expect(lexAttribute(cursor, conditionalBindingContext)).toEqual({
      state: LexerState.CONDITIONAL_BINDING_BODY,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['disabled'] }]
    });
    expect(cursor.peek()).toBe('}'.charCodeAt(0));
  });

  it('stops before the ) closing a directive', () => {
    const cursor = new LexerCursor('disabled)');
    expect(lexAttribute(cursor, directiveContext)).toEqual({
      state: LexerState.DIRECTIVE_BODY,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['disabled'] }]
    });
    expect(cursor.peek()).toBe(')'.charCodeAt(0));
  });

  it.each([
    ['in the tag body', context],
    ['in a block of a conditional binding', conditionalBindingContext]
  ])('throws on ) outside of a directive, %s', (_description, outerContext) => {
    expect(() => lexAttribute(new LexerCursor('a)b>'), outerContext)).toThrow('Unexpected \')\': there is no directive to close');
  });

  it.each([
    ['in the tag body', context],
    ['in a directive', directiveContext]
  ])('throws on } outside of a conditional binding, %s', (_description, outerContext) => {
    expect(() => lexAttribute(new LexerCursor('a}b>'), outerContext)).toThrow('Unexpected \'}\': there is no conditional binding to close');
  });

  it.each([
    ['in the tag body', context],
    ['in a directive', directiveContext],
    ['in a block of a conditional binding', conditionalBindingContext]
  ])('throws on ( inside the attribute name, %s, i.e. an event binding not separated by a space', (_description, outerContext) => {
    expect(() => lexAttribute(new LexerCursor('disabled(input)="f()">'), outerContext)).toThrow('Unexpected \'(\' in attribute name');
  });

  it.each([
    ['in the tag body', context],
    ['in a directive', directiveContext],
    ['in a block of a conditional binding', conditionalBindingContext]
  ])('reads the parentheses of a two-way binding as part of its name, %s', (_description, outerContext) => {
    const cursor = new LexerCursor('[(value)]="count">');
    expect(lexAttribute(cursor, outerContext)).toEqual({
      state: LexerState.ATTRIBUTE_VALUE,
      pushState: true,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['[(value)]'] }]
    });
  });

  it('stops before a ) closing a directive after the name of a two-way binding', () => {
    const cursor = new LexerCursor('[(value)])');
    expect(lexAttribute(cursor, directiveContext)).toEqual({
      state: LexerState.DIRECTIVE_BODY,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['[(value)]'] }]
    });
  });

  it('throws on a ( after the [ of a binding, once the name has started', () => {
    expect(() => lexAttribute(new LexerCursor('[a(b)]>'), context)).toThrow('Unexpected \'(\' in attribute name');
  });

  it('starts an attribute value after = and consumes the opening quote', () => {
    const cursor = new LexerCursor('class="foo">');
    expect(lexAttribute(cursor, context)).toEqual({
      state: LexerState.ATTRIBUTE_VALUE,
      pushState: true,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['class'] }]
    });
  });

  it('transitions to INTERPOLATION when the value starts with {', () => {
    const cursor = new LexerCursor('class="{value}">');
    expect(lexAttribute(cursor, context)).toEqual({
      state: LexerState.INTERPOLATION,
      pushState: true,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['class'] }]
    });
  });

  it('throws when = appears before any attribute name', () => {
    const cursor = new LexerCursor('="foo">');
    expect(() => lexAttribute(cursor, context)).toThrow('Attribute cannot start with \'=\'');
  });

  it('throws when the attribute value does not start with double quotes', () => {
    const cursor = new LexerCursor('class=foo>');
    expect(() => lexAttribute(cursor, context)).toThrow('Attribute value must start with double quotes \'"\'');
  });

  it.each([
    ['{...attrs} />', '{...attrs}'],
    ['{disabled()}>', '{disabled()}'],
    ['{ ...a({ b: \'}\' }) } id="a">', '{ ...a({ b: \'}\' }) }'],
    ['{a>', '{']
  ])('throws on braces standing for attributes, up to the one closing them, %j', (input, braces) => {
    const cursor = new LexerCursor(input);

    expect(() => lexAttribute(cursor, context)).toThrow('An attribute is written with its name, name="{ … }": the ones of an object cannot be written together');
    expect(input.slice(0, cursor.currentChar.index + 1)).toBe(braces);
  });

  it('throws on them in a branch of a conditional binding and in a directive too', () => {
    expect(() => lexAttribute(new LexerCursor('{...attrs} }'), conditionalBindingContext)).toThrow('An attribute is written with its name');
    expect(() => lexAttribute(new LexerCursor('{value})'), directiveContext)).toThrow('An attribute is written with its name');
  });

  it('throws when the attribute name starts with a double quote', () => {
    const cursor = new LexerCursor('"foo">');
    expect(() => lexAttribute(cursor, context)).toThrow('Attribute cannot start with \' or \"');
  });

  it('throws when the attribute name starts with a single quote', () => {
    const cursor = new LexerCursor('\'foo\'>');
    expect(() => lexAttribute(cursor, context)).toThrow('Attribute cannot start with \' or \"');
  });

  it.each([
    ['a"b>', '\'"\''],
    ['a\'+x`1`+\'="x">', '\'\'\''],
    ['a<b>', '\'<\''],
    ['a\\b>', '\'\\\''],
    ['a\u0007b>', 'U+0007']
  ])('throws on a character no attribute name can hold once the name has started, %j', (input, char) => {
    expect(() => lexAttribute(new LexerCursor(input), context)).toThrow(`${char} cannot be part of an attribute name`);
  });

  it('reads the name of a class binding with what the name of a class holds', () => {
    expect(lexAttribute(new LexerCursor('class.[&>p]:w-1/2="{on()}">'), context)).toEqual({
      state: LexerState.INTERPOLATION,
      pushState: true,
      tokens: [{ type: TokenType.ATTRIBUTE, parts: ['class.[&>p]:w-1/2'] }]
    });
  });

  it('ends the name of a class binding without value where the tag, the directive or the block closes', () => {
    expect(lexAttribute(new LexerCursor('class.on/>'), context).tokens).toEqual([{ type: TokenType.ATTRIBUTE, parts: ['class.on'] }]);
    expect(lexAttribute(new LexerCursor('class.on)'), directiveContext).state).toBe(LexerState.DIRECTIVE_BODY);
  });

  it('throws on an event written right after the name of a class binding', () => {
    expect(() => lexAttribute(new LexerCursor('class.on(click)="a()">'), context)).toThrow('Unexpected \'(\' in attribute name');
  });
});
