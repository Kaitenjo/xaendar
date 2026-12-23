import type { ExtensionElementDefinitionFunction } from './extension-element-definition-function.type';
import type { ExtensionElementHoverFunction } from './extension-element-hover-function.type';
import type { ExtensionElementSemanticTokensFunction } from './extension-element-semantic-tokens-function.type';

/**
 * What an extension gives the editor for the elements holding the data it took from them (`ExtensionElement.attributes`,
 * stored in `ElementNode.extensions`): an element is not a node of the extension, so the functions of `ExtensionEditor`
 * for its nodes never see it. The language server calls these for the elements of the extension only, wrapped as the
 * others are.
 */
export type ExtensionEditorElement = {
  /**
   * What the editor shows when the cursor rests on one of these elements.
   */
  hover?: ExtensionElementHoverFunction;
  /**
   * What the editor leads to from one of these elements.
   */
  definition?: ExtensionElementDefinitionFunction;
  /**
   * What the editor colors in each of these elements.
   */
  semanticTokens?: ExtensionElementSemanticTokensFunction;
};
