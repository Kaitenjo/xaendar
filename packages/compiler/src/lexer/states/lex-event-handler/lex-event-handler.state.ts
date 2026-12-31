import { CR, DOUBLE_QUOTE, LEFT_BRACKET, LF, LPAREN, RIGHT_BRACKET, SPACE, TAB } from '../../../costants/chars.constant';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { EventToken } from '../../types/tokens/event-token.type';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { LexerTransitionFunctionReturnType } from '../../types/transition-function/transition-function-return-type.type';
import { IDENTIFIER } from '../../utils/chars/chars.utils';
import { resolveTagBodyState } from '../../utils/tag-body-state/tag-body-state.utils';

/**
 * Matches the path of a method, `save` or `cart.save`: the text an error can write as a call.
 */
const METHOD_PATH = new RegExp(`^${IDENTIFIER}(?:\\??\\.${IDENTIFIER})*$`, 'u');

/**
 * Consumes the handler side of a DOM event binding after `=`.
 * Emits an EVENT_HANDLER token and optionally transitions to EVENT_PARAMETER.
 *
 * @param cursor - The lexer cursor positioned after `=`.
 * @param context - The lexer context, whose history tells the construct the event binding is declared in.
 * @returns Transition result with EVENT_HANDLER token and next state.
 * @throws If the handler is empty, holds whitespace, calls the method with `?.(`, or its value ends before the `(` of
 *   the call (`(click)="save"`).
 */
export function lexEventHandler(cursor: LexerCursor, context: LexerTransitionFunctionContext): LexerTransitionFunctionReturnType {
  let read = true;
  let handlerName = '';
  // The brackets open in the path of the method: a double quote in them is the one of a key (`handlers["save"]()`)
  let brackets = 0;
  let retVal!: LexerTransitionFunctionReturnType;

  while (read) {
    switch (cursor.peek()) {
      // Tabs and line breaks are no more part of the name than spaces are
      case SPACE:
      case TAB:
      case LF:
      case CR:
        throw 'No spaces are allowed in event handler name';
        
      case LPAREN:
        if (!handlerName) {
          throw 'Event handler cannot be empty';
        }

        if (handlerName.endsWith('?.')) {
          throw 'A listener cannot call a method with ?.(: write a method that does it';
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
      case RIGHT_BRACKET:
        cursor.advance();
        brackets += cursor.currentChar.code === LEFT_BRACKET ? 1 : -1;
        handlerName = `${handlerName}${cursor.currentChar.value}`;
        break;

      case DOUBLE_QUOTE:
        if (brackets <= 0) {
          throw describeMissingCall(handlerName, context.tokens.at(-1) as EventToken);
        }

      // Break is missing on purpose: the quote of a key is part of the path

      default:
        cursor.advance();
        handlerName = `${handlerName}${cursor.currentChar.value}`;
    }
  }

  return retVal;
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
