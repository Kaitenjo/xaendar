import { BUILTIN_KEYWORDS } from '../../../costants/builtin-keywords.constant.js';
import type { ExtensionKeyword } from '../../../extension/types/extension-keyword.type.js';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model.js';
import type { ExtensionStateName } from '../../../extension/types/extension-state-name.type.js';
import { LexerState } from '../../types/lexer-state.enum.js';
import { TokenType } from '../../types/token-type.enum.js';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type.js';
import { LexerTransitionFunctionReturnType } from '../../types/transition-function/transition-function-return-type.type.js';
import { IDENTIFIER_PART } from '../../utils/chars/chars.utils.js';

/**
 * A word of lower case letters followed by whitespace, as the keywords of the blocks are, which an extension may declare:
 * matched from the cursor.
 */
const EXTENSION_KEYWORD = /[a-z]+(?=[ \t\r\n])/y;

/**
 * The `never` of `@default never;`, a whole word: matched from the cursor (see `peekMatch`).
 */
const NEVER_KEYWORD = new RegExp(`never(?!${IDENTIFIER_PART})`, 'uy');

/**
 * The keywords of the blocks, each one followed by whitespace (a space, a tab or a line break), as the other states read
 * it: matched from the cursor (see `peekMatch`), one per keyword.
 */
const KEYWORDS: ReadonlyMap<string, RegExp> = new Map(BUILTIN_KEYWORDS.map(keyword => [keyword, new RegExp(`${keyword}[ \\t\\r\\n]`, 'y')]));

/**
 * Dispatches on a `@keyword` to determine which flow-control directive begins here.
 * Recognises `@if`, `@for`, `@empty`, `@else`, `@switch`, `@case`, `@default`, `@hydrate`, `@client`, `@placeholder`, `@try`,
 * `@catch`, `@defer`, `@loading`, `@error`, `@await`, `@render`, `@let` and `@import`. The parentheses following `@catch`, `@error`,
 * `@defer`, `@hydrate`, `@placeholder`, `@loading` and `@empty` are optional (see {@link lexBlockWithParameters}), and
 * `@default never;` is a statement without block (see {@link lexDefault}).
 * Advances the cursor past the keyword and transitions to the appropriate next state.
 *
 * @param cursor - The lexer cursor positioned on the `@` character.
 * @param context - The lexer context, whose history tells whether a `@default never;` is declared among the bindings
 *   of a tag.
 * @returns Transition result with the matching flow-control token and next state.
 * @throws If the keyword is unknown, or `@default never` is not followed by `;`.
 */
export function lexFlowControl(cursor: LexerCursor, context: LexerTransitionFunctionContext): LexerTransitionFunctionReturnType {
  let retVal!: LexerTransitionFunctionReturnType;

  // Consume '@' character
  cursor.advance();

  if (matchesKeyword(cursor, 'for')) {
    cursor.advance(4);
    retVal = {
      state: LexerState.FLOW_CONTROL_CONDITION,
      tokens: [{
        type: TokenType.FOR
      }],
      pushState: true
    };
  } else if (matchesKeyword(cursor, 'if')) {
    cursor.advance(2);
    retVal = {
      state: LexerState.FLOW_CONTROL_CONDITION,
      tokens: [{
        type: TokenType.IF
      }],
      pushState: true
    };
  } else if (matchesKeyword(cursor, 'empty')) {
    cursor.advance(6);
    // Read with its parentheses, if any, which the parser rejects: @empty takes no parameters
    retVal = lexBlockWithParameters(cursor, TokenType.EMPTY);
  } else if (matchesKeyword(cursor, 'else')) {
    cursor.advance(5);
    retVal = lexElse(cursor);
  } else if (matchesKeyword(cursor, 'switch')) {
    cursor.advance(7);
    retVal = {
      state: LexerState.FLOW_CONTROL_CONDITION,
      tokens: [{
        type: TokenType.SWITCH
      }],
      pushState: true
    };
  } else if (matchesKeyword(cursor, 'case')) {
    cursor.advance(5);
    retVal = {
      state: LexerState.CASE_FLOW_CONTROL_CONDITION,
      tokens: [{
        type: TokenType.CASE
      }],
      pushState: true
    };
  } else if (matchesKeyword(cursor, 'default')) {
    cursor.advance(8);
    retVal = lexDefault(cursor, context);
  } else if (matchesKeyword(cursor, 'hydrate')) {
    cursor.advance(8);
    retVal = lexBlockWithParameters(cursor, TokenType.HYDRATE);
  } else if (matchesKeyword(cursor, 'client')) {
    cursor.advance(7);
    retVal = {
      state: LexerState.FLOW_CONTROL_BLOCK,
      tokens: [{
        type: TokenType.CLIENT
      }]
    };
  } else if (matchesKeyword(cursor, 'placeholder')) {
    cursor.advance(12);
    retVal = lexBlockWithParameters(cursor, TokenType.PLACEHOLDER);
  } else if (matchesKeyword(cursor, 'render')) {
    cursor.advance(7);
    retVal = {
      state: LexerState.RENDER,
      tokens: [{
        type: TokenType.RENDER
      }]
    };
  } else if (matchesKeyword(cursor, 'let')) {
    cursor.advance(4);
    retVal = {
      state: LexerState.LET,
      tokens: [{
        type: TokenType.LET
      }]
    };
  } else if (matchesKeyword(cursor, 'import')) {
    cursor.advance(7);
    retVal = {
      state: LexerState.IMPORT
    };
  } else if (matchesKeyword(cursor, 'try')) {
    cursor.advance(4);
    retVal = {
      state: LexerState.FLOW_CONTROL_BLOCK,
      tokens: [{
        type: TokenType.TRY
      }]
    };
  } else if (matchesKeyword(cursor, 'catch')) {
    cursor.advance(6);
    retVal = lexBlockWithParameters(cursor, TokenType.CATCH);
  } else if (matchesKeyword(cursor, 'defer')) {
    cursor.advance(6);
    retVal = lexBlockWithParameters(cursor, TokenType.DEFER);
  } else if (matchesKeyword(cursor, 'loading')) {
    cursor.advance(8);
    retVal = lexBlockWithParameters(cursor, TokenType.LOADING);
  } else if (matchesKeyword(cursor, 'error')) {
    cursor.advance(6);
    retVal = lexBlockWithParameters(cursor, TokenType.ERROR);
  } else if (matchesKeyword(cursor, 'await')) {
    cursor.advance(6);
    // The resources it waits for, between parentheses, as the condition of an @if
    retVal = {
      state: LexerState.FLOW_CONTROL_CONDITION,
      tokens: [{
        type: TokenType.AWAIT
      }],
      pushState: true
    };
  } else {
    const keyword = findExtensionKeyword(cursor, context);
    if (!keyword) {
      throw 'Unknown flow-control keyword';
    }

    retVal = lexExtensionKeyword(cursor, keyword);
  }

  return retVal
}

/**
 * Finds the keyword of an extension starting right after the cursor, followed by whitespace as the ones of the compiler
 * are.
 *
 * @param cursor - The lexer cursor positioned before the keyword.
 * @param context - The lexer context, holding the extensions of the compilation, if any.
 * @returns What the extensions declare for the keyword, `undefined` when none does.
 */
function findExtensionKeyword(cursor: LexerCursor, context: LexerTransitionFunctionContext): ExtensionKeyword | undefined {
  const { registry } = context;
  if (!registry) {
    return undefined;
  }

  EXTENSION_KEYWORD.lastIndex = cursor.currentChar.index + 1;
  const word = EXTENSION_KEYWORD.exec(cursor.source)?.[0];
  return word ? registry.getKeyword(word) : undefined;
}

/**
 * Lexes the keyword of a block of an extension: the generic lexer emits its token, then reads the parameters between
 * parentheses as the condition of an `@if` when it takes some, or the block; a keyword the extension reads with a lexer
 * state of its own hands what follows it to the state, which emits the tokens.
 *
 * @param cursor - The lexer cursor positioned before the keyword.
 * @param keyword - What the extension declares for it.
 * @returns Transition result with the token of the keyword and the next state.
 */
function lexExtensionKeyword(cursor: LexerCursor, keyword: ExtensionKeyword): LexerTransitionFunctionReturnType {
  // Consume the keyword and the whitespace after it
  cursor.advance(keyword.keyword.length + 1);
  const type = { type: TokenType.EXTENSION, extension: keyword.extension, kind: keyword.kind, role: keyword.role } as const;
  if (keyword.state) {
    return { state: keyword.state as ExtensionStateName, tokens: [type] };
  }

  if (keyword.parameters === 'required') {
    return { state: LexerState.FLOW_CONTROL_CONDITION, tokens: [type], pushState: true };
  }

  // Read with its parentheses, if any, which the parser rejects for a keyword taking none
  if (!cursor.peekMatchAfterSpaces('(')) {
    return { state: LexerState.FLOW_CONTROL_BLOCK, tokens: [type] };
  }

  cursor.skipSpaces();
  return { state: LexerState.FLOW_CONTROL_CONDITION, tokens: [type], pushState: true };
}

/**
 * Tells whether a keyword of a block, followed by whitespace, starts right after the cursor (see {@link KEYWORDS}).
 *
 * @param cursor - The lexer cursor positioned before the keyword.
 * @param keyword - The keyword.
 * @returns `true` when it does.
 */
function matchesKeyword(cursor: LexerCursor, keyword: string): boolean {
  return cursor.peekMatch(KEYWORDS.get(keyword)!);
}

/**
 * Lexes what follows `@else`: the condition of an `@else if`, the keywords separated by any whitespace, or the block of
 * the `@else`.
 *
 * @param cursor - The lexer cursor positioned on the whitespace after `@else`.
 * @returns Transition result with the ELSE_IF token and the condition, or the ELSE token and the block.
 */
function lexElse(cursor: LexerCursor): LexerTransitionFunctionReturnType {
  // The whitespace is skipped only before an `if`: the end of the template right after `@else` is the parser's to report
  if (!cursor.peekMatchAfterSpaces('if')) {
    return { state: LexerState.FLOW_CONTROL_BLOCK, tokens: [{ type: TokenType.ELSE }] };
  }

  cursor.skipSpaces();
  if (matchesKeyword(cursor, 'if')) {
    cursor.advance(3);
    return { state: LexerState.FLOW_CONTROL_CONDITION, tokens: [{ type: TokenType.ELSE_IF }], pushState: true };
  }

  return { state: LexerState.FLOW_CONTROL_BLOCK, tokens: [{ type: TokenType.ELSE }] };
}

/**
 * Lexes what follows `@default`: the block of its branch, or `never;`, the statement of an exhaustive `@switch`, which
 * declares no branch and returns to the content, or to the bindings of the tag, holding the `@switch`.
 *
 * @param cursor - The lexer cursor positioned after `@default `.
 * @param context - The lexer context, whose history tells whether the `@switch` is declared among the bindings of a tag.
 * @returns Transition result with the DEFAULT token, flagged `never` for `@default never;`.
 * @throws If `@default never` is not followed by `;`.
 */
function lexDefault(cursor: LexerCursor, context: LexerTransitionFunctionContext): LexerTransitionFunctionReturnType {
  if (!cursor.peekMatchAfterSpaces('never')) {
    return { state: LexerState.FLOW_CONTROL_BLOCK, tokens: [{ type: TokenType.DEFAULT }] };
  }

  cursor.skipSpaces();
  if (!cursor.peekMatch(NEVER_KEYWORD)) {
    return { state: LexerState.FLOW_CONTROL_BLOCK, tokens: [{ type: TokenType.DEFAULT }] };
  }

  cursor.advance(5);
  if (!cursor.peekMatchAfterSpaces(';')) {
    throw '@default never declares no branch: end it with a semicolon, as in @default never;';
  }

  cursor.skipSpaces();
  // consume ';'
  cursor.advance();
  return {
    // The state opening a tag stays on the state stack until the tag is closed.
    state: context.history.includes(LexerState.TAG_OPEN_NAME) ? LexerState.CONDITIONAL_BINDING_BODY : LexerState.TEXT,
    tokens: [{ type: TokenType.DEFAULT, never: true }]
  };
}

/**
 * Lexes the keyword of a block whose parameters, between parentheses, are optional: the name of the error a `@catch` and
 * an `@error` receive, as `catch (error)` does in JavaScript, the triggers of a `@defer` and of a `@hydrate`, which wait
 * for `idle` without them, and the times of a `@placeholder` and of a `@loading`.
 *
 * @param cursor - The lexer cursor positioned after the keyword.
 * @param type - The token of the keyword.
 * @returns Transition result reading the parameters as a condition, when there are some, or the block.
 */
function lexBlockWithParameters(cursor: LexerCursor, type: TokenType.CATCH | TokenType.ERROR | TokenType.DEFER | TokenType.HYDRATE | TokenType.PLACEHOLDER | TokenType.LOADING | TokenType.EMPTY): LexerTransitionFunctionReturnType {
  if (!cursor.peekMatchAfterSpaces('(')) {
    return { state: LexerState.FLOW_CONTROL_BLOCK, tokens: [{ type }] };
  }

  cursor.skipSpaces();
  return { state: LexerState.FLOW_CONTROL_CONDITION, tokens: [{ type }], pushState: true };
}