import { DOUBLE_QUOTE } from '../../../costants/chars.constant';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { resolveTagBodyState } from '../tag-body-state/tag-body-state.utils';

/**
 * Matches what follows the call of a listener whose value is not closed right after it: whitespace, then the quote, the
 * end of the tag or the one of the template.
 */
const UNCLOSED = /\s*(?:"|\/?>|$)/y;

/**
 * Ends the parameters of an event handler: consumes the `)` closing them and the `"` closing the event binding.
 *
 * @param cursor - The lexer cursor positioned right before the `)` closing the parameters.
 * @param context - The lexer context, whose history tells the construct the event binding is declared in.
 * @returns The state lexing the bindings of the tag, or of the construct, after the event binding.
 * @throws When the `)` is not followed by a double quote: the listener does more than one call, or nothing closes its value.
 */
export function closeEventParameters(cursor: LexerCursor, context: LexerTransitionFunctionContext): LexerState {
  // Consume ')'
  cursor.advance();

  if (cursor.peek() !== DOUBLE_QUOTE) {
    UNCLOSED.lastIndex = cursor.currentChar.index + 1;
    throw UNCLOSED.test(cursor.source)
      ? 'The value of a listener ends with its call: write \'"\' right after the \')\''
      : 'A listener makes one call: do the rest in a method';
  }

  // Consume '"'
  cursor.advance();
  return resolveTagBodyState(context.history.at(-1));
}
