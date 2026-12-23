import type { ExtensionAttributeCompletion } from './extension-attribute-completion.type';
import type { ExtensionDirectiveCompletionContext } from './extension-directive-completion-context.type';

/**
 * Tells what the editor proposes for the value of an argument of a directive.
 *
 * @param context - Where the value is being written, and the project.
 * @returns The values, none or `undefined` when the extension proposes nothing there.
 */
export type ExtensionDirectiveCompleteFunction = (context: ExtensionDirectiveCompletionContext) => readonly ExtensionAttributeCompletion[] | undefined;
