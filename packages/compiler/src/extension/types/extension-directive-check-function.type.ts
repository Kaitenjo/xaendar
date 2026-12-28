import type { ExtensionDirectiveArgument } from './extension-directive-argument.type';
import type { ExtensionDirectiveCheckContext } from './extension-directive-check-context.type';

/**
 * Checks an argument of a directive, reporting its problems to the context. One that throws fails the build, naming the
 * extension; the editor logs it and shows the template without the check.
 *
 * @param argument - The argument.
 * @param context - Where it is written, the project, and what reports a problem.
 */
export type ExtensionDirectiveCheckFunction = (argument: ExtensionDirectiveArgument, context: ExtensionDirectiveCheckContext) => void;
