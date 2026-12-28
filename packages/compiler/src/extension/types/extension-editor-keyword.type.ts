import type { ExtensionEditorContext } from './extension-editor-context.type';

/**
 * How the editor proposes the keyword of a block of an extension.
 */
export type ExtensionEditorKeyword = {
  /**
   * The keyword, without the `@`.
   */
  keyword: string;
  /**
   * Where it is proposed.
   */
  context: ExtensionEditorContext;
  /**
   * What it is, shown beside the keyword.
   */
  detail?: string;
  /**
   * The snippet inserted for it, `keyword` by default.
   */
  insert?: string;
};
