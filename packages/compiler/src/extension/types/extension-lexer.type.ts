import type { Dictionary } from '@xaendar/types';
import type { ExtensionBlock } from './extension-block.type';
import type { ExtensionLexerStateFunction } from './extension-lexer-state-function.type';

/**
 * What an extension adds to the lexer.
 */
export type ExtensionLexer = {
  /**
   * The blocks it declares, which the lexer recognizes by their keyword.
   */
  blocks?: readonly ExtensionBlock[];
  /**
   * The states it adds to the lexer, by name: a state is entered from the keyword of a block declaring it (see
   * `ExtensionBlock.state`), or from another state of the extension.
   */
  states?: Dictionary<string, ExtensionLexerStateFunction>;
};
