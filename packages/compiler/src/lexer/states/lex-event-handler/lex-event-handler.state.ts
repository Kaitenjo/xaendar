import { CR, DOUBLE_QUOTE, LEFT_BRACKET, LF, LPAREN, SPACE, TAB } from '../../../costants/chars.constant';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { EventToken } from '../../types/tokens/event-token.type';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { LexerTransitionFunctionReturnType } from '../../types/transition-function/transition-function-return-type.type';
import { findClosing } from '../../utils/balanced-text/balanced-text.utils';
import { IDENTIFIER } from '../../utils/chars/chars.utils';
import { resolveTagBodyState } from '../../utils/tag-body-state/tag-body-state.utils';

/**
 * Matches the path of a method, `save` or `cart.save`: the text an error can write as a call.
 */
const METHOD_PATH = new RegExp(`^${IDENTIFIER}(?:\\??\\.${IDENTIFIER})*$`, 'u');

/**
 * The error of whitespace in the handler of an event.
 */
const SPACES = 'No spaces are allowed in event handler name';

/**
 * The error of an arrow function written as the handler of an event.
 */
const ARROW_FUNCTION = 'A listener is a call, not an arrow function: write the call alone, e.g. (click)="save()"';

/**
 * Matches what follows a call whose result the handler goes on from: a member, a key or another call, after any `!`.
 * Not the `?` of a conditional operator nor the `!` of a comparison, which a handler cannot hold.
 */
const CONTINUES = /!*(?:\?\.|[.[(])/y;

/**
 * Matches what {@link CONTINUES} does, after whitespace: a chain of calls written on several lines.
 */
const CONTINUES_AFTER_SPACE = /\s+!*(?:\?\.|[.[(])/y;

/**
 * Matches the `=>` an arrow function goes on with after its parameters.
 */
const ARROW = /\s*=>/y;

/**
 * Consumes the handler side of a DOM event binding after `=`.
 * Emits an EVENT_HANDLER token and optionally transitions to EVENT_PARAMETER.
 *
 * The call of the event is the last one: a call before it is part of the handler (`dialog()?.close` of
 * `dialog()?.close()`), read whole with its arguments, as the keys are (`handlers["save"]`).
 *
 * @param cursor - The lexer cursor positioned after `=`.
 * @param context - The lexer context, whose history tells the construct the event binding is declared in.
 * @returns Transition result with EVENT_HANDLER token and next state.
 * @throws If the handler is empty, starts with a parenthesis, holds whitespace, is an arrow function, calls the method with `?.(`, or its value ends before the `(` of
 *   the call (`(click)="save"`).
 */
export function lexEventHandler(cursor: LexerCursor, context: LexerTransitionFunctionContext): LexerTransitionFunctionReturnType {
  let read = true;
  let handlerName = '';
  let retVal!: LexerTransitionFunctionReturnType;

  while (read) {
    switch (cursor.peek()) {
      // Tabs and line breaks are no more part of the name than spaces are
      case SPACE:
      case TAB:
      case LF:
      case CR:
        throw isFollowedBy(cursor, ARROW, 0) ? ARROW_FUNCTION : SPACES;

      case LPAREN:
        const group = readGroup(cursor);
        if (!handlerName) {
          throw describeMissingName(cursor, group);
        }

        if (handlerName.endsWith('?.')) {
          throw 'A listener cannot call a method with ?.(: write a method that does it';
        }

        if (group && isFollowedBy(cursor, CONTINUES, group.length)) {
          cursor.advance(group.length);
          handlerName = `${handlerName}${group}`;
          break;
        }

        if (group && isFollowedBy(cursor, CONTINUES_AFTER_SPACE, group.length)) {
          throw SPACES;
        }

        let state = LexerState.EVENT_PARAMETER;
        // consume '('
        cursor.advance();

        if (cursor.peekMatch(')"')) {
          cursor.advance(2);
          state = resolveTagBodyState(context.history.at(-1));
        }

        retVal = {
          state,
          tokens: [{
            type: TokenType.EVENT_HANDLER,
            parts: [handlerName]
          }]
        };
        read = false;
        break;

      case LEFT_BRACKET:
        const key = readGroup(cursor) ?? '[';
        cursor.advance(key.length);
        handlerName = `${handlerName}${key}`;
        break;

      case DOUBLE_QUOTE:
        throw describeMissingCall(handlerName, context.tokens.at(-1) as EventToken);

      default:
        cursor.advance();
        handlerName = `${handlerName}${cursor.currentChar.value}`;
    }
  }

  return retVal;
}

/**
 * Reads the group the next character opens, without consuming it.
 *
 * @param cursor - The lexer cursor positioned before the character opening the group.
 * @returns The text of the group, with the characters around it, `undefined` when nothing closes it.
 */
function readGroup(cursor: LexerCursor): string | undefined {
  const open = cursor.currentChar.index + 1;
  const close = findClosing(cursor.source, open);
  return close === undefined ? undefined : cursor.source.slice(open, close + 1);
}

/**
 * Tells what follows some of the next characters, without consuming any.
 *
 * @param cursor - The lexer cursor.
 * @param pattern - The sticky pattern of what may follow.
 * @param length - How many characters to pass over.
 * @returns `true` if the pattern matches right after them.
 */
function isFollowedBy(cursor: LexerCursor, pattern: RegExp, length: number): boolean {
  pattern.lastIndex = cursor.currentChar.index + 1 + length;
  return pattern.test(cursor.source);
}

/**
 * Describes the value of an event binding that starts with a parenthesis.
 *
 * @param cursor - The lexer cursor positioned before the parenthesis.
 * @param group - The text between the parentheses, with them, `undefined` when nothing closes it.
 * @returns The message of the error: an arrow function, no name at all (`()`), or a value the method is called on.
 */
function describeMissingName(cursor: LexerCursor, group: string | undefined): string {
  if (group && isFollowedBy(cursor, ARROW, group.length)) {
    return ARROW_FUNCTION;
  }

  return group === '()' ? 'Event handler cannot be empty' : 'A listener cannot start with a parenthesis: write a method that does it';
}

/**
 * Describes the value of an event binding that ends without calling a method.
 *
 * @param handler - The text of the value.
 * @param event - The token of the event, the last one emitted.
 * @returns The message of the error, with the call to write.
 */
function describeMissingCall(handler: string, { parts: [name] }: EventToken): string {
  return handler
    ? `(${name})="${handler}" calls no method: write a call, e.g. (${name})="${METHOD_PATH.test(handler) ? handler : 'save'}()"`
    : 'Event handler cannot be empty';
}
