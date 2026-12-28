import type { ExtensionDirectiveEditorContext } from './extension-directive-editor-context.type';

/**
 * What the editor tells an extension about the argument the cursor rests on.
 */
export type ExtensionDirectivePositionContext = ExtensionDirectiveEditorContext & {
  /**
   * The offset of the cursor in the template, inside the span of the argument.
   */
  readonly offset: number;
};
