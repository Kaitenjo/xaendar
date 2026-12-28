import type { ExtensionDefinition } from './extension-definition.type';
import type { ExtensionDirectiveArgument } from './extension-directive-argument.type';
import type { ExtensionDirectivePositionContext } from './extension-directive-position-context.type';

/**
 * Tells where the value of an argument of a directive is defined.
 *
 * @param argument - The argument the cursor rests on.
 * @param context - Where it is, and the project.
 * @returns The definitions, none or `undefined` when the extension knows none there.
 */
export type ExtensionDirectiveDefinitionFunction = (argument: ExtensionDirectiveArgument, context: ExtensionDirectivePositionContext) => readonly ExtensionDefinition[] | undefined;
