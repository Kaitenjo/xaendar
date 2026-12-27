import { PositiveInteger, TupleOfLength } from '@xaendar/types';
import { EMPTY_REGISTRY } from '../../../costants/empty-registry.constant';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { Token } from '../../../lexer/types/token.type';
import type { ConditionToken } from '../../../lexer/types/tokens/condition-token.type';
import { EOFToken } from '../../../lexer/types/tokens/eof-token.type';
import { isNotBlank } from '../../../lexer/utils/chars/chars.utils';
import { Cursor } from '../../../models/cursor/cursor';
import type { ElementNamespace } from '../../../types/element-namespace.type';
import type { Span } from '../../../types/span.type';
import { findSpan } from '../../../utils/span/span.utils';
import { CurrentToken } from '../../types/current-token.type';

/**
 * How many nodes and conditional bindings a node of a template can be nested into: the parser of HTML stops nesting
 * elements at 512 too.
 *
 * N.B. Every stage of the compiler, and the editor, walks the nodes and the conditional bindings recursively: a
 * template nesting thousands of them (5,000 `<div>`) exhausted the stack with a `RangeError` pointing nowhere. Do not
 * remove the limit, nor raise it past what the stages read without exhausting the stack.
 */
export const MAX_DEPTH = 512;

/**
 * Cursor abstraction used by the Parser to navigate
 * through a sequence of tokens produced by the Lexer.
 *
 * Responsibilities:
 * - Sequential token consumption
 * - Lookahead (peek) operations without mutating state
 * - Handling end-of-file conditions
 *
 * This class does not perform parsing itself: it only
 * manages position and access to the token stream.
 */
export class ParserCursor extends Cursor {
  /**
   * The namespace the nodes being parsed are created in: set by the element parsing its children, for their time.
   */
  public namespace: ElementNamespace = 'html';
  /**
   * The tag name of the element whose children are being parsed, `undefined` at the top level: set by the element
   * parsing its children, for their time.
   */
  public parentTag: string | undefined;
  /**
   * The tag name of the closest element above what is being parsed under which the parser of the browser may read a raw
   * text element (`<xmp>`, `<iframe>`…) otherwise than as its text, `undefined` without one: a `<select>`, the
   * `<title>` of an `<svg>` (`title`, never set by the one of HTML), an `<mglyph>` or an `<malignmark>`, the last two
   * kept below a `<select>` nested in them. Set by that element parsing its children, for their time.
   */
  public markupAncestor: string | undefined;
  /**
   * Whether what is being parsed is the content of a `<template>` declared by name, which a `@render` writes wherever
   * it stands: set by the template parsing its children, for their time.
   */
  public inDeclaredTemplate = false;
  /**
   * The local names the `@import` statements parsed so far declare: two imports cannot share one, which the generated
   * module would declare twice.
   */
  public readonly importedNames = new Set<string>();
  /**
   * How many nodes and conditional bindings enclose what is being parsed: `0` at the top level.
   */
  private _depth = 0;
  /**
   * Representation of the current token.
   *
   * - `index`: absolute index within the token array
   * - `value`: current token object (or EOF token)
   *
   * An index of `-1` indicates that the cursor has not
   * yet consumed any token, the length of the token array
   * that it has reached EOF: peeking from there keeps
   * giving EOF instead of starting over from the first token.
   */
  private readonly _currentToken: CurrentToken = {
    value: { type: TokenType.EOF },
    index: -1
  };

  /**
   * Returns a read-only snapshot of the current token.
   */
  public getCurrentToken<TokenType extends Exclude<Token, EOFToken>>(): Readonly<CurrentToken<TokenType>> {
    return this._currentToken as Readonly<CurrentToken<TokenType>>;
  }

  /**
   * How many nodes and conditional bindings enclose what is being parsed: `0` at the top level.
   */
  public get depth(): number {
    return this._depth;
  }

  /**
   * Counts a node or a conditional binding among those enclosing what is parsed next, until `leave` is called. A branch
   * of an `@if` counts too: it is nested in the one before it.
   *
   * @param span - Where the error points: the keyword of a conditional binding or of a branch; left out for a node,
   *   which the parser locates itself.
   * @throws When `MAX_DEPTH` nodes and conditional bindings already enclose it.
   */
  public enter(span?: Span): void {
    if (this._depth === MAX_DEPTH) {
      throw new Error(`The template nests more than ${MAX_DEPTH} elements, blocks and bindings into one another: move part of it into a component or a template`, { cause: span });
    }

    this._depth++;
  }

  /**
   * Stops counting the nodes or the conditional bindings `enter` counted last, once they are parsed.
   *
   * @param count - How many: the branches of a conditional binding are left together.
   */
  public leave(count = 1): void {
    this._depth -= count;
  }

  /**
   * Creates a new ParserCursor for the given token array.
   *
   * @param input - The full source text to operate on. 
   * @param _tokens - The array of tokens to navigate.
   * @param registry - The extensions of the compilation, which the functions parsing their tokens read.
   */
  constructor(input: string, private readonly _tokens: Token[], public readonly registry: ExtensionRegistry = EMPTY_REGISTRY) { 
    super(input)
  }

  /**
   * Advances the cursor by the specified number of tokens.
   *
   * Updates the current token and its index. Past the last token the cursor
   * stays on EOF, with the length of the token array as index.
   *
   * @param chars - Number of tokens to advance. Must be >= 1.
   * @throws When `chars` is less than 1.
   */
  public advance(chars = 1): void {
    if (chars < 1) {
      throw `${chars} is not a valid value. Please enter a number equal or greater than 1`;
    }

    const newIndex = this._currentToken.index + chars;

    if (newIndex >= this._tokens.length) {
      this._currentToken.value = { type: TokenType.EOF  };
      this._currentToken.index = this._tokens.length;
    } else {
      this._currentToken.index = newIndex;
      this._currentToken.value = this._tokens[newIndex];
    }
  }

  /**
   * Peeks ahead in the token stream without advancing the cursor.
   *
   * Supports:
   * - Single-token lookahead
   * - Multi-token lookahead
   * - Optional offset from the current token
   *
   * @returns
   * - A single Token when peeking one token
   * - An array of Tokens when peeking multiple tokens
   *
   * @throws Error with cause `EOF` if the peek exceeds the token array
   */
  public peek<T extends Token = Token>(): T;
  public peek<OffSet extends number, T extends Token = Token>(options?: { offset?: PositiveInteger<OffSet> }): T;
  public peek<T extends Token = Token>(chars: 1): T;
  public peek<OffSet extends number, T extends Token = Token>(chars: 1, options?: { offset?: PositiveInteger<OffSet> }): T; 
  public peek<ReadChars extends number, T extends Token = Token>(chars: PositiveInteger<ReadChars>): TupleOfLength<ReadChars, T>; 
  public peek<ReadChars extends number, OffSet extends number, T extends Token = Token>(chars: PositiveInteger<ReadChars>, options?: { offset?: PositiveInteger<OffSet> }): TupleOfLength<ReadChars, T>;
  public peek(charsOrOptions?: number | { offset?: number }, options?: { offset?: number }): Token | Token[] {
    const tokens = typeof charsOrOptions === 'number' ? charsOrOptions : 1;
    const offset = (typeof charsOrOptions === 'object' ? charsOrOptions : options)?.offset ?? 0;
    return tokens === 1 ? this.peekOneToken(this._currentToken.index + offset + 1) : this.peekMany(tokens, offset);
  }

  /**
   * Peeks the next token between braces holding only the branches of a block, as the ones of a `@switch`: the cursor
   * passes over the whitespace written around them, which lays them out and is no content.
   *
   * @returns The next token that is not a text made of whitespace.
   */
  public peekBranch(): Token {
    let token = this.peek();
    while (token.type === TokenType.TEXT && !isNotBlank(token.parts[0])) {
      this.advance();
      token = this.peek();
    }

    return token;
  }

  /**
   * Finds the span of a text written verbatim in the template, e.g. the name of an attribute inside the span of
   * its token, which covers the `="` following the name too.
   *
   * @param text - The text to find.
   * @param from - The offset the search starts from, usually the start of the span of the token holding the text.
   * @returns The span of the first occurrence of the text from `from` onwards, or an empty span at `from` when it is not found.
   */
  public findSpan(text: string, from: number): Span {
    return findSpan(this.input, text, from);
  }

  /**
   * Finds the span of the condition of a flow-control keyword inside its parentheses, e.g. `cond` in `@if (cond)`.
   *
   * @param token - The CONDITION token, whose span starts before the opening parenthesis.
   * @returns The span of the condition.
   */
  public findConditionSpan(token: ConditionToken): Span {
    return this.findSpan(token.parts[0], this.findSpan('(', token.span.start).end);
  }

  /**
   * Peeks multiple tokens ahead.
   *
   * @param chars - The number of tokens to peek.
   * @param offset - The number of tokens to skip after the current one before the first one peeked.
   * @returns The tokens, an EOF token for each one past the end.
   */
  private peekMany(chars: number, offset: number): Token[] {
    const peekedTokens = new Array<Token>;
    const nextTokenIndex = this._currentToken.index + offset + 1;

    for (let i = nextTokenIndex; i < nextTokenIndex + chars; i++) {
      peekedTokens.push(this.peekOneToken(i));
    }

    return peekedTokens;
  }

  /**
   * Peeks a single token at the given absolute index.
   */
  private peekOneToken(index: number): Token {
    return index < this._tokens.length ? this._tokens[index] : { type: TokenType.EOF };
  }
}
