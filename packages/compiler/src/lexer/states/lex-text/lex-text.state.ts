import { dropsLeadingNewline } from '@xaendar/internals';
import { AT_SIGN, CR, GREATER_THEN, LEFT_BRACE, LESS_THAN, LF, RIGHT_BRACE } from '../../../costants/chars.constant.js';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model.js';
import type { KeywordRole } from '../../types/keyword-role.type.js';
import type { LexerStateName } from '../../types/lexer-state-name.type';
import { endOfFile, LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model.js';
import { LexerState } from '../../types/lexer-state.enum.js';
import { TokenType } from '../../types/token-type.enum.js';
import type { TokenWithOptionalSpan } from '../../types/token-with-optional-span.type.js';
import { Token } from '../../types/token.type.js';
import type { TagOpenNameToken } from '../../types/tokens/tag-open-name-token.type.js';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type.js';
import { LexerTransitionFunctionReturnType } from '../../types/transition-function/transition-function-return-type.type.js';
import { findContentEnd, findContentStart, isNotBlank } from '../../utils/chars/chars.utils.js';
import { getKeywordRole } from '../../utils/keyword-role/keyword-role.utils.js';

/**
 * The end tag of each element whose content the parser of HTML does not parse, by the name of the element in lower
 * case: the content of `<script>` and `<style>` is text up to their end tag, the one of `<plaintext>` up to the end
 * of the input.
 *
 * N.B. None of them can be written in a template, which the parser tells at their tag: the lexer only has to get
 * there. Read as a content of the template, a stylesheet or a script failed first on its `@media` or its `{`, with an
 * error about a keyword or an interpolation that said nothing of the element.
 */
const UNPARSED_END_TAGS: ReadonlyMap<string, RegExp> = new Map([
  ['script', /<\/script[\s/>]/gi],
  ['style', /<\/style[\s/>]/gi],
  ['plaintext', /(?!)/g]
]);

/**
 * Consumes plain text content, accumulating characters until a structural boundary
 * is reached: `<` (tag open/close), `{` (interpolation), `@` (flow-control),
 * or `}` (block close). Emits a TEXT token if non-blank text was accumulated, or whitespace that is content
 * (see {@link isRenderedWhitespace}). The whitespace a template starts (see {@link isTemplateStart}) and ends with is
 * dropped from its text too: the line break ending the file, which editors and the formatter add, would be rendered as a
 * space after a component laid out inline. A character reference (`&#32;`) is no whitespace yet, and stays.
 *
 * @param cursor - The lexer cursor positioned at the start of text content.
 * @param context - The lexer context used to detect flow-control block boundaries.
 * @returns Transition result with an optional TEXT token and the next state.
 */
export function lexText(cursor: LexerCursor, context: LexerTransitionFunctionContext): LexerTransitionFunctionReturnType {
  let read = true;
  let text = '';
  let lineBreak = false;
  let retVal!: LexerTransitionFunctionReturnType
  const openedElement = findOpenedElement(context.tokens);
  const endTag = openedElement && UNPARSED_END_TAGS.get(openedElement.toLowerCase());
  if (endTag) {
    return lexUnparsedText(cursor, endTag);
  }

  if (openedElement && dropsLeadingNewline(openedElement)) {
    skipLeadingLineBreak(cursor);
  }

  const start = cursor.currentChar.index + 1;
  try {
    while (read) {
      switch (cursor.peek()) {
        case LESS_THAN:
          /*
            If after '<' we read a '/', we suppose we're approaching a ClosureTag, otherwise an OpenTag: also for a
            '<' ending the input, which the state of the tag reports as a tag never closed. Peeking at the character
            after it would end the text here, dropping the '<' without an error
          */
          const nextState = cursor.peekMatch('</') ? LexerState.TAG_CLOSE : LexerState.TAG_OPEN_NAME;
          retVal = { state: nextState }
          read = false;
          break;
  
        case LEFT_BRACE:
          retVal = { 
            state: LexerState.INTERPOLATION,
            pushState: true
          };
          read = false;
          break;
        
        case AT_SIGN:
          retVal = {
            state: LexerState.FLOW_CONTROL
          }
          read = false;
          break;
  
        case RIGHT_BRACE:
          if (context.history[context.history.length - 1] === LexerState.FLOW_CONTROL_BLOCK) {
            cursor.advance();
            /*
              Each token gets its own span: sharing the range of the state, an error on the `}` underlined the text
              before it, and one on the text the `}` too
            */
            const brace = cursor.currentChar.index;
            const tokens = new Array<TokenWithOptionalSpan>;
            if (isNotBlank(text) || (text && context.preformatted)) {
              tokens.push({ type: TokenType.TEXT, parts: [text], span: { start, end: brace } });
            }
            tokens.push({ type: TokenType.BLOCK_CLOSE, span: { start: brace, end: brace + 1 } });

            retVal = { 
              state: LexerState.TEXT,
              tokens,
              popState: true 
            };
            read = false;
          } else {
            cursor.advance();
            text = `${text}${cursor.currentChar.value}`;
          }
          break;
  
        /*
          Line breaks are kept, as in HTML, where CR LF and a lone CR are read as LF.
          The LF is appended before peeking at the character after a CR, which throws at the end of the file.
        */
        case LF:
          cursor.advance();
          text = `${text}\n`;
          lineBreak = true;
          break;

        case CR:
          cursor.advance();
          text = `${text}\n`;
          lineBreak = true;

          if (cursor.peek() === LF) {
            cursor.advance();
          }
          break;
  
        default:
          cursor.advance();
          text = `${text}${cursor.currentChar.value}`;
      }
    }
  } catch (err) {
    /* 
      If the template ends with a text, we cannot determine when the text actually ends, 
      so we catch the expection and, if text is not empty, we emit a TEXT token.

      The next state will be TEXT with the accumulated text equal to empty
      due to have reached end of file the previous state transition, so the
      condition will not be met and the expection will be thrown with the same error
      causing the correct exit from the lexer loop.
    */
    if (text && err instanceof Error && err.cause === endOfFile) {
      text = text.slice(0, findContentEnd(text));
      retVal = { 
        state: LexerState.TEXT,
      };
    } else {
      throw err;
    }
  }


  /*
    If the first read character trigger a StateChange
    The cumulative `text` variable will be empty

    In this case we must NOT add any token

    Ex:
    Template starts with a tag:
      `<div ...`
    Or an interpolation:
      `{ myVariable }`
  */
  const hasContent = isNotBlank(text);
  if (hasContent && isTemplateStart(context.tokens)) {
    text = text.slice(findContentStart(text));
  }

  retVal.tokens ??= (hasContent || isRenderedWhitespace(text, lineBreak, retVal.state, cursor, context)
    ? [{ type: TokenType.TEXT, parts: [text] }]
    : undefined);

  return retVal
}

/**
 * Tells whether nothing is written before a text but the `@import` statements and the `@let`, which render nothing.
 *
 * N.B. Deliberate, for speed: the tokens are read from the last one, which answers at once for the texts inside the
 * template. Read from the first, a template starting with many `@let` had all of them read again at each of its texts.
 *
 * @param tokens - The tokens emitted before the text.
 * @returns `true` if the text is the first content of the template, `false` otherwise.
 */
function isTemplateStart(tokens: readonly Token[]): boolean {
  return !tokens.findLast(({ type }) => type !== TokenType.IMPORT && type !== TokenType.IMPORT_PATH && type !== TokenType.LET && type !== TokenType.LET_DECLARATION);
}

/**
 * Finds the element whose content starts after the tokens.
 *
 * @param tokens - The tokens emitted so far.
 * @returns The tag name, as written, when the last token closes an opening tag, `undefined` otherwise.
 */
function findOpenedElement(tokens: readonly Token[]): string | undefined {
  // No tag is written among the bindings of another one: the last name is the one of the tag just closed
  return tokens.at(-1)?.type === TokenType.TAG_OPEN_END
    ? tokens.findLast((token): token is TagOpenNameToken => token.type === TokenType.TAG_OPEN_NAME)!.parts[0]
    : undefined;
}

/**
 * Passes over the line break right after the `>` of an opening tag, as the HTML parser does for the elements whose first
 * line can be written under their tag, such as `<pre>`: one after a comment, or after an empty interpolation, is content.
 *
 * @param cursor - The lexer cursor, where a text starts.
 */
function skipLeadingLineBreak(cursor: LexerCursor): void {
  const { source, currentChar: { index } } = cursor;
  if (source.charCodeAt(index) !== GREATER_THEN) {
    return;
  }

  const next = source.charCodeAt(index + 1);
  if (next === LF || next === CR) {
    cursor.advance(next === CR && source.charCodeAt(index + 2) === LF ? 2 : 1);
  }
}

/**
 * Reads the content of an element the parser of HTML does not parse as it is written, up to its end tag or to the
 * end of the input: no comment, interpolation, block nor tag is read in it.
 *
 * @param cursor - The lexer cursor, after the `>` of the opening tag.
 * @param endTag - The pattern of the end tag (see {@link UNPARSED_END_TAGS}).
 * @returns Transition result with the TEXT token of the content, unless it is blank, and the state of the end tag,
 *   or the one of a text when the element is never closed.
 * @throws The end of the input, when nothing follows the opening tag.
 */
function lexUnparsedText(cursor: LexerCursor, endTag: RegExp): LexerTransitionFunctionReturnType {
  const { source } = cursor;
  const start = cursor.currentChar.index + 1;
  if (start === source.length) {
    // Throws the end of the input, which ends the lexer as after any text
    cursor.peekVerbatim();
  }

  endTag.lastIndex = start;
  const end = endTag.exec(source)?.index ?? source.length;
  if (end > start) {
    cursor.advance(end - start);
  }

  const text = source.slice(start, end);
  return {
    state: end === source.length ? LexerState.TEXT : LexerState.TAG_CLOSE,
    tokens: isNotBlank(text) ? [{ type: TokenType.TEXT, parts: [text] }] : undefined
  };
}

/**
 * Tells whether a whitespace-only text is content, not the layout of the template: the one separating two nodes on the
 * same line (see {@link separatesNodes}) and, inside a `<pre>` or another element whose whitespace is content, every one
 * but the one before the keyword of a branch (`@else`, `@case`), which has nowhere to be rendered, and the one ending the
 * input.
 *
 * @param text - The whitespace-only text.
 * @param lineBreak - Whether the text holds a line break.
 * @param nextState - The state following the text.
 * @param cursor - The lexer cursor, before what follows the text.
 * @param context - The lexer context.
 * @returns `true` if the text has to be kept, `false` otherwise.
 */
function isRenderedWhitespace(text: string, lineBreak: boolean, nextState: LexerStateName, cursor: LexerCursor, context: LexerTransitionFunctionContext): boolean {
  if (!text) {
    return false;
  }

  return context.preformatted
    ? nextState !== LexerState.TEXT && !(nextState === LexerState.FLOW_CONTROL && getNextKeywordRole(cursor, context.registry) === 'branch')
    : !lineBreak && separatesNodes(nextState, cursor, context);
}

/**
 * Tells whether a text separates two nodes: an interpolation, an element, a block or a `@render` before it, and one of
 * them after it. A space between them is content, as in `{ first } { second }` or `{ price } @if (old) { … }`, unlike the
 * whitespace that starts or ends the content of an element or of a block.
 *
 * @param nextState - The state following the text.
 * @param cursor - The lexer cursor, before what follows the text.
 * @param context - The lexer context: its last token tells what precedes the text.
 * @returns `true` if the text separates two nodes, `false` otherwise.
 */
function separatesNodes(nextState: LexerStateName, cursor: LexerCursor, context: LexerTransitionFunctionContext): boolean {
  const previousToken = context.tokens.at(-1);
  return !!previousToken && endsNode(previousToken.type) && startsNode(nextState, cursor, context.registry);
}

/**
 * Tells whether a token ends a node: an interpolation, or the cast closing it, an element closed by its closing tag or
 * self-closed, a block, a `@render`, or a construct read by the lexer state of an extension, whose tokens are its own.
 *
 * @param type - The type of the token.
 * @returns `true` if the token ends a node, `false` otherwise.
 */
function endsNode(type: TokenType): boolean {
  switch (type) {
    case TokenType.INTERPOLATION_EXPRESSION:
    case TokenType.CAST:
    case TokenType.TAG_CLOSE_NAME:
    case TokenType.TAG_SELF_CLOSE:
    case TokenType.BLOCK_CLOSE:
    case TokenType.RENDER_CALL:
    case TokenType.EXTENSION:
      return true;

    default:
      return false;
  }
}

/**
 * Tells whether a node starts after a text: an interpolation, an opening tag, a block or a `@render`. The keyword of a
 * branch (`@else`, `@case`) goes on with the block before it, and a `@let` renders nothing.
 *
 * @param state - The state following the text.
 * @param cursor - The lexer cursor, before what follows the text.
 * @param registry - The extensions, whose keywords the template may use.
 * @returns `true` if a node starts there, `false` otherwise.
 */
function startsNode(state: LexerStateName, cursor: LexerCursor, registry?: ExtensionRegistry): boolean {
  switch (state) {
    case LexerState.INTERPOLATION:
    case LexerState.TAG_OPEN_NAME:
      return true;

    case LexerState.FLOW_CONTROL:
      return getNextKeywordRole(cursor, registry) === 'block';

    default:
      return false;
  }
}

/**
 * Tells what the keyword after a text starts.
 *
 * @param cursor - The lexer cursor, before the `@` of the keyword.
 * @param registry - The extensions, whose keywords the template may use.
 * @returns The role of the keyword, `undefined` for one nothing declares.
 */
function getNextKeywordRole(cursor: LexerCursor, registry?: ExtensionRegistry): KeywordRole | undefined {
  return getKeywordRole(cursor.source, cursor.currentChar.index + 2, registry);
}
