import { slice } from '@xaendar/common';
import { Dictionary } from '@xaendar/types';
import type { ExtensionRegistry } from '../../extension/registry/extension-registry.model';
import { BYTE_ORDER_MARK, CR, LF, SPACE } from '../../costants/chars.constant';
import { PREFORMATTED_ELEMENTS } from '../../costants/preformatted-elements.constant';
import { TemplateError } from '../../models/template-error/template-error.model';
import { Span } from '../../types/span.type';
import { lexAttributeValue } from '../states/lex-attribute-value/lex-attribute-value.state';
import { lexAttribute } from '../states/lex-attribute/lex-attribute.state';
import { lexCaseFlowControlCondition } from '../states/lex-case-flow-control-condition/lex-case-flow-control-condition.state';
import { lexCast } from '../states/lex-cast/lex-cast.state';
import { lexConditionalBindingBody } from '../states/lex-conditional-binding-body/lex-conditional-binding-body.state';
import { lexDefaultFlowControlCondition } from '../states/lex-default-flow-control-condition/lex-default-flow-control-condition.state';
import { lexDirectiveBody } from '../states/lex-directive-body/lex-directive-body.state';
import { lexDirective, lexStructuralDirective } from '../states/lex-directive/lex-directive.state';
import { lexElementRef } from '../states/lex-element-ref/lex-element-ref.state';
import { lexEventHandler } from '../states/lex-event-handler/lex-event-handler.state';
import { lexEventParameter } from '../states/lex-event-parameter/lex-event-parameter.state';
import { lexEvent } from '../states/lex-event/lex-event.state';
import { lexFlowControlBlock } from '../states/lex-flow-control-block/lex-flow-control-block.state';
import { lexFlowControl } from '../states/lex-flow-control/lex-flow-control';
import { lexImportPath } from '../states/lex-import-path/lex-import-path.state';
import { lexImport } from '../states/lex-import/lex-import.state';
import { lexInterpolation } from '../states/lex-interpolation/lex-interpolation.state';
import { lexLet } from '../states/lex-let/lex-let.state';
import { lexRender } from '../states/lex-render/lex-render.state';
import { lexTagBody } from '../states/lex-tag-body/lex-tag-body.state';
import { lexTagClose } from '../states/lex-tag-close/lex-tag-close.state';
import { lexTagOpenEnd } from '../states/lex-tag-open-end/lex-tag-open-end.state';
import { lexTagOpenName } from '../states/lex-tag-open-name/lex-tag-open-name.state';
import { lexTemplateDeclaration } from '../states/lex-template-declaration/lex-template-declaration.state';
import { lexText } from '../states/lex-text/lex-text.state';
import { endOfFile, LexerCursor } from '../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../types/lexer-state.enum';
import type { LexerStateName } from '../types/lexer-state-name.type';
import type { LexerTolerantResult } from '../types/lexer-tolerant-result.type';
import { TokenType } from '../types/token-type.enum';
import type { TokenWithOptionalSpan } from '../types/token-with-optional-span.type';
import { Token } from '../types/token.type';
import type { LexerTransitionFunctionContext } from '../types/transition-function/transition-function-context.type';
import { LexerTransitionFunction } from '../types/transition-function/transition-function.type';

/**
 * The states reading a construct that emit its first token only once it is read whole: the input ending while one of
 * them reads would drop the construct with no token telling the parser of it (see {@link Lexer.tokenize}). So does the
 * cast closing an interpolation or a parameter of an event: the token of the expression it casts is emitted, which
 * reads as a whole interpolation, and nothing tells the parser the cast, and the `}` after it, were never read. And so
 * does the path of an `@import`: the tokens of its names are emitted, which the parser reads as a statement followed
 * by its path.
 */
const UNANNOUNCED_STATES: ReadonlySet<LexerStateName> = new Set([
  LexerState.TAG_OPEN_NAME,
  LexerState.TAG_CLOSE,
  LexerState.INTERPOLATION,
  LexerState.CAST,
  LexerState.IMPORT,
  LexerState.IMPORT_PATH
]);

/**
 * The line breaks of a template, whatever the system it was written on.
 */
const LINE_BREAKS = /\r\n?|\n/;

/**
 * Utility class that emulates a cursor navigating through a template string.
 *
 * The cursor keeps track of the current character, its absolute position
 * within the text, and its logical position expressed as row and column.
 * This is useful when parsing or analyzing template content character by character.
 */
export class Lexer {
  /**
   * Cursor for navigating the input character stream.
   */
  private readonly _cursor: LexerCursor;
  /**
   * Current lexer state.
   */
  private _state: LexerStateName = LexerState.TEXT;
  /**
   * State stack used to support nested states (e.g. interpolations), from the outermost.
   *
   * N.B. Deliberate, for speed: a plain array, handed to the transition functions as it is. A `Stack` would copy it
   * on every read of its values, once per transition. Do not hand out copies.
   */
  private readonly _stack = new Array<LexerStateName>();
  /**
   * Accumulated list of tokens emitted during tokenization.
   */
  private readonly _tokens = new Array<Token>;
  /**
   * How many elements whose whitespace is content (see `PREFORMATTED_ELEMENTS`) are open, one inside the other, the tag
   * being read included.
   */
  private _preformatted = 0;
  /**
   * Whether the tag being read opens one of them, which its `/>` would close.
   */
  private _opensPreformatted = false;
  /**
   * The offset the state reading a construct the input ends inside of started at, `undefined` when the input ends in
   * the text: {@link tokenize} reports it, {@link tokenizeTolerant} keeps the tokens read before it.
   */
  private _unclosedStart: number | undefined;
  /**
   * Maps each lexer state to its corresponding transition function.
   */
  private readonly _states: Dictionary<string, LexerTransitionFunction> = {
    [LexerState.TEXT]: lexText,
    [LexerState.TAG_OPEN_NAME]: lexTagOpenName,
    [LexerState.TAG_BODY]: lexTagBody,
    [LexerState.TAG_OPEN_END]: lexTagOpenEnd,
    [LexerState.TAG_CLOSE]: lexTagClose,
    [LexerState.ATTRIBUTE]: lexAttribute,
    [LexerState.ATTRIBUTE_VALUE]: lexAttributeValue,
    [LexerState.EVENT]: lexEvent,
    [LexerState.EVENT_HANDLER]: lexEventHandler,
    [LexerState.EVENT_PARAMETER]: lexEventParameter,
    [LexerState.FLOW_CONTROL]: lexFlowControl,
    [LexerState.FLOW_CONTROL_CONDITION]: lexDefaultFlowControlCondition,
    [LexerState.CASE_FLOW_CONTROL_CONDITION]: lexCaseFlowControlCondition,
    [LexerState.FLOW_CONTROL_BLOCK]: lexFlowControlBlock,
    [LexerState.INTERPOLATION]: lexInterpolation,
    [LexerState.IMPORT]: lexImport,
    [LexerState.IMPORT_PATH]: lexImportPath,
    [LexerState.CONDITIONAL_BINDING_BODY]: lexConditionalBindingBody,
    [LexerState.DIRECTIVE]: lexDirective,
    [LexerState.DIRECTIVE_BODY]: lexDirectiveBody,
    [LexerState.STRUCTURAL_DIRECTIVE]: lexStructuralDirective,
    [LexerState.ELEMENT_REF]: lexElementRef,
    [LexerState.TEMPLATE_DECLARATION]: lexTemplateDeclaration,
    [LexerState.RENDER]: lexRender,
    [LexerState.CAST]: lexCast,
    [LexerState.LET]: lexLet
  }

  /**
   * The state the lexer is in: once the input is tokenized, the one it ended in, e.g. the attribute whose name the
   * input stops in the middle of.
   *
   * @returns The current state.
   */
  public get state(): LexerStateName {
    return this._state;
  }

  /**
   * The states opening the current one, from the outermost: e.g. the directive whose bindings hold the current state.
   *
   * @returns The opening states.
   */
  public get history(): readonly LexerStateName[] {
    return this._stack;
  }

  /**
   * Creates a new Lexer instance for the given template content.
   *
   * @param _input - The full template text to tokenise. A byte order mark starting it is passed over: it tells the
   *   encoding of the file, which whoever read the file left there, and is no content of the template.
   * @param _registry - The extensions, whose keywords and lexer states are read besides the ones of the compiler. Without
   *   one, or with one holding none, the lexer reads what it always did.
   */
  constructor(private readonly _input: string, private readonly _registry?: ExtensionRegistry) {
    this._cursor = new LexerCursor(this._input);
    if (_registry && !_registry.isEmpty) {
      for (const [name, state] of _registry.lexerStates) {
        this._states[name] = state;
      }
    }

    /*
      N.B. Do not leave it to the text: U+FEFF is no whitespace laying out a template (see `isAsciiWhitespace`), so a
      template saved with a byte order mark would render it, and could not start with an @import
    */
    if (this._input.charCodeAt(0) === BYTE_ORDER_MARK) {
      this._cursor.advance();
    }
  }

  /**
   * Runs the lexer over the input string and returns the full token array.
   * Drives the state machine until EOF is reached, or until a token is emitted that ends the part of the input to lex.
   *
   * @param isLast - Tells whether a token is the last one to lex: the input after the state that emitted it is not lexed.
   * @returns Array of all tokens produced from the input.
   * @throws A `TemplateError` pointing to the part of the input that cannot be tokenized.
   */
  public tokenize(isLast?: (token: Token) => boolean): Token[] {
    const error = this._tokenize(isLast);
    if (error) {
      throw error;
    }

    // The input ends inside a construct (`<div`, `{ a`, `a < b`): what was read of it would be dropped with no token
    if (this._unclosedStart !== undefined) {
      const detail = 'Unexpected end of the template: a tag, an interpolation or an @import is not closed';
      throw new TemplateError(`[Lexer] ${this._cursor.getPositionFromCharacterIndex(this._unclosedStart)} - ${detail}`, { start: this._unclosedStart, end: this._input.length }, detail);
    }

    return this._tokens;
  }

  /**
   * Runs the lexer like {@link tokenize}, but an error doesn't throw: it stops the tokenization, and is returned together
   * with the tokens emitted before it and the state the lexer ended in, so that the part of a template that cannot be
   * tokenized as a whole (e.g. while the user is typing) can still be read.
   *
   * @param isLast - Tells whether a token is the last one to lex: the input after the state that emitted it is not lexed.
   * @returns The tokens emitted, the state the lexer ended in and the error that stopped it, if any.
   */
  public tokenizeTolerant(isLast?: (token: Token) => boolean): LexerTolerantResult {
    const error = this._tokenize(isLast);
    const result: LexerTolerantResult = { tokens: this._tokens, state: this._state };
    if (error) {
      result.error = error;
    }

    return result;
  }

  /**
   * Drives the state machine until EOF is reached, until a token is emitted that ends the part of the input to lex, or
   * until a state fails.
   *
   * @param isLast - Tells whether a token is the last one to lex: the input after the state that emitted it is not lexed.
   * @returns The error of the state that failed, pointing to the part of the input it was reading, `undefined` if none failed.
   */
  private _tokenize(isLast?: (token: Token) => boolean): TemplateError | undefined {
    let eof = false;
    const cursor = this._cursor;
    let stateStartIndex = -1;
    /*
      N.B. Deliberate, for speed: the states read the history and the tokens as they grow, never copies of them. A copy
      of the tokens per transition made the tokenization quadratic (seconds for a large template). Do not copy them
    */
    const context: LexerTransitionFunctionContext = { history: this._stack, tokens: this._tokens };
    if (this._registry && !this._registry.isEmpty) {
      context.registry = this._registry;
    }


    while (!eof) {
      try {
        stateStartIndex = cursor.currentChar.index + 1;
        const transitionFunction = this._states[this._state];
        if (!transitionFunction) {
          throw `Unknown lexer state "${this._state}": a lexer state of an extension is named as the qualified name of the state, e.g. state: '@acme/fake:count'`;
        }

        const { state, tokens, popState, pushState } = transitionFunction(cursor, context);

        if (tokens?.length) {
          const stateEndIndex = cursor.currentChar.index + 1;
          this._appendTokens(tokens, { start: stateStartIndex, end: stateEndIndex });
          context.preformatted = this._preformatted > 0;
        }

        if (pushState) {
          this._stack.push(this._state);
        }

        if (popState) {
          this._stack.pop();
        }

        this._state = state;
        if (tokens?.length && isLast?.(this._tokens[this._tokens.length - 1])) {
          eof = true;
        }
      } catch (err) {
        const isError = err instanceof Error;
        if (isError && err.cause === endOfFile) {
          eof = true;
          /*
            A tag name, a closing tag, an interpolation, a cast or an @import the input ends inside of has emitted no
            token telling it is cut: the parser would never know of it. The other constructs have emitted their opening
            token, and the parser reports what they miss
          */
          if (UNANNOUNCED_STATES.has(this._state)) {
            this._unclosedStart = stateStartIndex;
          }
        } else {
          const neighbourhood = 15;
          // The start of the input when no line break or space comes first
          let startInterval = 0;
          let i = stateStartIndex;
          let stop = false;

          /*
            We assure that the first word of neighbourhood
            to be printed fully and not cut

            When we find a space we are sure the word is ended
          */
          while (!stop && i >= 0) {
            const charCode = this._input.charCodeAt(i);
            if (charCode === LF || charCode === CR || (stateStartIndex - i > neighbourhood && charCode === SPACE)) {
              // + 1 to ignore the LF, CR or SPACE in the interval to be printed
              startInterval = i + 1;
              stop = true;
            } else {
              i--;
            } 
          }

          const currentIndex = cursor.currentChar.index;
          /*
            To print successfully the character that throw the expection we need to add 1 to the stateEndIndex

            If state throw when reading the first character currentIndex and stateStartIndex are equal
            Just in this case we need to add an extra 1 (and we obtain + 2)

            Never past the end of the input: a state failing on its last character (`text @`) has none after it
          */
          const stateEndIndex = Math.min(currentIndex <= stateStartIndex ? currentIndex + 2 : currentIndex + 1, this._input.length);
          // The end of the input when no line break or space comes first
          let endInterval = this._input.length;
          i = stateEndIndex;
          stop = false;

          /*
            We assure that the last word of neighbourhood
            to be printed fully and not cut

            When we find a space or the row is finished we are sure the word is ended
          */
          while (!stop && i < this._input.length) {
            const charCode = this._input.charCodeAt(i);
            if (charCode === LF || charCode === CR || (i - stateEndIndex > neighbourhood && charCode === SPACE)) {
              // The end of the slice is excluded: the LF, CR or SPACE is not printed, the character before it is
              endInterval = i;
              stop = true;
            } else {
              i++;
            } 
          }
          
          const read = slice(this._input, stateStartIndex, stateEndIndex);
          // The line breaks an error starts or ends with are not shown, nor is the line before the first ones or after the last ones
          const fromLine = read.replace(/^[\r\n]+/, '');
          const wrongText = trimLineBreaksEnd(fromLine);
          const previousNeighbourhood = fromLine.length < read.length ? '' : slice(this._input, startInterval, stateStartIndex).trimStart();
          const nextNeighbourhood = wrongText.length < fromLine.length ? '' : slice(this._input, stateEndIndex, endInterval).trimEnd();
          const message = isError ? err.message : `${err}`;
          /*
            The part in error is marked by a line of carets below it, which reads the same in a terminal, in the log of
            a CI and in the overlay of the dev server. An error going on over several lines is marked on its last one,
            the last one shown
          */
          const lastLine = ` ---> ${previousNeighbourhood}${wrongText}`.split(LINE_BREAKS).at(-1)!;
          const marked = Math.min(wrongText.length, lastLine.length);
          const indent = lastLine.slice(0, lastLine.length - marked).replace(/[^\t]/g, ' ');
          return new TemplateError(
            // The position of the character the state stopped at, the one it could not read
            `[Lexer] ${cursor.getPositionFromCharacterIndex(currentIndex + 1)} - ${message}\n ---> ${previousNeighbourhood}${wrongText}${nextNeighbourhood}\n${indent}${'^'.repeat(marked || 1)}`,
            { start: stateStartIndex, end: stateEndIndex },
            message
          );
        }
      }
    }

    return undefined;
  }

  /**
   * Appends the tokens a state emitted, ensuring every one has a source span.
   *
   * States can provide a more accurate `token.span` (e.g. Event Parameter and Import States)
   * otherwise the lexer falls back to the full state-consumption range.
   *
   * N.B. Deliberate, for speed: the span is set on the token the state created, which nothing else holds, and the
   * token is appended in a loop. A copy of every token, appended by a spread, cost an object per token. Do not copy them.
   *
   * @param tokens - The tokens emitted by a state.
   * @param fallbackSpan - The range of the input the state consumed, for the tokens without a span of their own.
   */
  private _appendTokens(tokens: TokenWithOptionalSpan[], fallbackSpan: Span): void {
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      token.span ??= fallbackSpan;
      this._tokens.push(token as unknown as Token);
      this._countPreformatted(token as unknown as Token);
    }
  }

  /**
   * Counts the elements whose whitespace is content the lexer is in, as their tags are read.
   *
   * N.B. Deliberate, for speed: counted once per token. Looked for among the tokens at each text, the open elements would
   * make the tokenization quadratic.
   *
   * @param token - The token emitted.
   */
  private _countPreformatted(token: Token): void {
    switch (token.type) {
      case TokenType.TAG_OPEN_NAME:
        this._opensPreformatted = PREFORMATTED_ELEMENTS.has(token.parts[0].toLowerCase());
        this._preformatted += Number(this._opensPreformatted);
        break;

      case TokenType.TAG_SELF_CLOSE:
        this._preformatted -= Number(this._opensPreformatted);
        break;

      // A closing tag with no opening one, which the parser rejects, closes nothing
      case TokenType.TAG_CLOSE_NAME:
        this._preformatted -= Number(this._preformatted > 0 && PREFORMATTED_ELEMENTS.has(token.parts[0].toLowerCase()));
        break;
    }
  }
}

/**
 * Removes the line breaks a text ends with.
 *
 * N.B. Deliberate, for speed: the pattern `/[\r\n]+$/` is tried again from each line break of the text, and takes a time
 * growing with the square of their number.
 *
 * @param text - The text.
 * @returns The text without them.
 */
function trimLineBreaksEnd(text: string): string {
  let end = text.length;
  while (end && (text.charCodeAt(end - 1) === LF || text.charCodeAt(end - 1) === CR)) {
    end--;
  }

  return text.slice(0, end);
}
