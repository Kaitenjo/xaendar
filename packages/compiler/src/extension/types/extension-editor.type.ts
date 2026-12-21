import type { Dictionary } from '@xaendar/types';
import type { ExtensionEditorKeyword } from './extension-editor-keyword.type';
import type { ExtensionLayoutRule } from './extension-layout-rule.type';

/**
 * What an extension gives the editor tooling.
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
};
