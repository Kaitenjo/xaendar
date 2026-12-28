import type { ExtensionDirectiveArgument } from './extension-directive-argument.type';
import type { ExtensionDirectivePositionContext } from './extension-directive-position-context.type';
import type { ExtensionHover } from './extension-hover.type';

/**
 * Tells what the editor shows on an argument of a directive.
 *
 * @param argument - The argument the cursor rests on.
 * @param context - Where it is, and the project.
 * @returns What to show, `undefined` when the extension has nothing to say there.
 */
export type ExtensionDirectiveHoverFunction = (argument: ExtensionDirectiveArgument, context: ExtensionDirectivePositionContext) => ExtensionHover | undefined;
