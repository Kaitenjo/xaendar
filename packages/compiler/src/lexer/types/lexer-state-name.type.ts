import type { ExtensionStateName } from '../../extension/types/extension-state-name.type';
import type { LexerState } from './lexer-state.enum';

/**
 * The name of a lexer state: one of the compiler (`LexerState`), or the qualified name of one of an extension.
 */
export type LexerStateName = LexerState | ExtensionStateName;
