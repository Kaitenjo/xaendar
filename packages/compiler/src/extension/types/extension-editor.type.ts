import type { Dictionary } from '@xaendar/types';
import type { ExtensionAttributesFunction } from './extension-attributes-function.type';
import type { ExtensionDefinitionFunction } from './extension-definition-function.type';
import type { ExtensionDiagnosticsFunction } from './extension-diagnostics-function.type';
import type { ExtensionEditorElement } from './extension-editor-element.type';
import type { ExtensionEditorKeyword } from './extension-editor-keyword.type';
import type { ExtensionHoverFunction } from './extension-hover-function.type';
import type { ExtensionLayoutRule } from './extension-layout-rule.type';
import type { ExtensionSemanticTokensFunction } from './extension-semantic-tokens-function.type';

/**
 * What an extension gives the editor tooling. The language server calls its functions for the nodes of the extension
 * only, and wraps each call: one that throws is logged and skipped for the request, the editor answering as if the
 * extension had nothing to say.
 *
 * Extensions run inside the language server, which bundles its own copy of TypeScript: they must not import `typescript`.
 */
export type ExtensionEditor = {
  /**
   * How the keywords of its blocks are proposed, by keyword: the ones it does not describe are proposed with no detail,
   * in the content of a template (the blocks) or after the block they follow (the branches).
   */
  keywords?: readonly ExtensionEditorKeyword[];
  /**
   * How the formatter lays out the blocks reading their own lexer states, by keyword: the ones it does not describe are
   * left as written. The blocks the generic lexer reads are laid out as the ones of the compiler.
   */
  layout?: Dictionary<string, ExtensionLayoutRule>;
  /**
   * What the editor shows when the cursor rests on a node of the extension, where it has nothing else to show.
   */
  hover?: ExtensionHoverFunction;
  /**
   * What the editor leads to from a node of the extension, where it has nowhere else to lead.
   */
  definition?: ExtensionDefinitionFunction;
  /**
   * What the editor colors in each node of the extension, with the legend of the language server.
   */
  semanticTokens?: ExtensionSemanticTokensFunction;
  /**
   * The same for the elements holding the data the extension took from them (`ExtensionElement.attributes`), which are not
   * nodes of the extension.
   */
  element?: ExtensionEditorElement;
  /**
   * What the editor proposes where an attribute is being written, on any element: the names the extension reserves and the
   * values it knows.
   */
  attributes?: ExtensionAttributesFunction;
  /**
   * The problems the editor shows in a template that compiles, besides the errors of the stages of the extension: what the
   * files of the project say about it.
   */
  diagnostics?: ExtensionDiagnosticsFunction;
};
