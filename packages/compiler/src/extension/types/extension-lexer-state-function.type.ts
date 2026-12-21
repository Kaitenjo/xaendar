import type { LexerCursor } from '../../lexer/types/lexer-cursor/lexer-cursor.model';
import type { LexerTransitionFunctionContext } from '../../lexer/types/transition-function/transition-function-context.type';
import type { LexerTransitionFunctionReturnType } from '../../lexer/types/transition-function/transition-function-return-type.type';

/**
 * A lexer state of an extension: a transition function like the ones of the compiler, which names the next state with
 * the name of a state of the compiler (`LexerState`) or the qualified name of one of an extension (`name:state`, see
 * `getExtensionStateName`), and emits the tokens of the extension (`type: 'extension'`).
 *
 * @param cursor - The lexer cursor.
 * @param context - The lexer context.
 * @returns The next state, the tokens emitted and the operations on the stack of states.
 */
export type ExtensionLexerStateFunction = (cursor: LexerCursor, context: LexerTransitionFunctionContext) => LexerTransitionFunctionReturnType;
