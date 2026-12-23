import type { ExtensionDirectiveArgument } from './extension-directive-argument.type';
import type { ExtensionDirectiveEditorContext } from './extension-directive-editor-context.type';
import type { ExtensionSemanticToken } from './extension-semantic-token.type';

/**
 * Tells what the editor colors in an argument of a directive.
 *
 * @param argument - The argument.
 * @param context - The template and the project.
 * @returns The parts, none or `undefined` when it colors none.
 */
export type ExtensionDirectiveSemanticTokensFunction = (argument: ExtensionDirectiveArgument, context: ExtensionDirectiveEditorContext) => readonly ExtensionSemanticToken[] | undefined;
