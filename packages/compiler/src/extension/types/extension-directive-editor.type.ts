import type { ExtensionDirectiveCompleteFunction } from './extension-directive-complete-function.type';
import type { ExtensionDirectiveDefinitionFunction } from './extension-directive-definition-function.type';
import type { ExtensionDirectiveHoverFunction } from './extension-directive-hover-function.type';
import type { ExtensionDirectiveSemanticTokensFunction } from './extension-directive-semantic-tokens-function.type';

/**
 * What an extension gives the editor for the arguments of a directive (`ExtensionDirective.editor`). The language server wraps
 * each call: one that throws is logged and skipped, the editor answering as if the extension had nothing to say.
 */
export type ExtensionDirectiveEditor = {
  /**
   * What the editor proposes while a value is being written between quotes: the ones of the argument, or the ones of a string
   * its expression is or chooses (`to="{ admin() ? '/admin' : '/us|' }"`).
   */
  readonly complete?: ExtensionDirectiveCompleteFunction;
  /**
   * What the editor shows when the cursor rests on an argument, where it has nothing else to show (the declaration of the
   * input on its name, what TypeScript knows of a name of the expression).
   */
  readonly hover?: ExtensionDirectiveHoverFunction;
  /**
   * What the editor leads to from an argument, where it has nowhere else to lead.
   */
  readonly definition?: ExtensionDirectiveDefinitionFunction;
  /**
   * What the editor colors in an argument, with the legend of the language server.
   */
  readonly semanticTokens?: ExtensionDirectiveSemanticTokensFunction;
};
