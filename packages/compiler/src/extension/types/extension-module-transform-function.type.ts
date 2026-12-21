import type { ExtensionModuleContext } from './extension-module-context.type';
import type { ExtensionModuleResult } from './extension-module-result.type';
import type { ExtensionModule } from './extension-module.type';

/**
 * Transforms a module of the project, a TypeScript or JavaScript file and never a template, when the options of the build have
 * an entry for the extension: the tool (the Vite plugin) runs it on each module that is not in `node_modules`, in the order
 * of the registry, each given the code the one before returned. Neither the type-check nor the editor runs it.
 *
 * It reads the code with `context.typescript` and returns the new code with its source map, or `undefined` when the module
 * is to stay as it is, which is what it does for most of them: decide cheaply (a look at the text) before parsing anything.
 *
 * @param module - The code of the module and the name of its file.
 * @param context - The options of the extension, TypeScript and how to report a problem.
 * @returns The new code and what maps it to the old, `undefined` to leave the module unchanged.
 * @throws An `Error`, whose `cause` may be the span of the code it is about, when a module cannot be transformed: the build fails.
 */
export type ExtensionModuleTransformFunction = (module: ExtensionModule, context: ExtensionModuleContext) => ExtensionModuleResult | undefined;
