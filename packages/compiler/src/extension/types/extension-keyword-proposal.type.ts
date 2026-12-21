import type { ExtensionEditorKeyword } from './extension-editor-keyword.type';

/**
 * A keyword of an extension the editor proposes: how the extension describes it, and the extension.
 */
export type ExtensionKeywordProposal = ExtensionEditorKeyword & {
  /**
   * The name of the extension.
   */
  extension: string;
};
