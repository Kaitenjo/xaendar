import type { ExtensionModuleCheckContext } from './extension-module-check-context.type';
import type { ExtensionModule } from './extension-module.type';

/**
 * Checks a TypeScript or JavaScript module of the project, changing nothing (see `CompilerExtension.checkModule`). It is asked
 * once for each version of the module, so what it reports depends on the text of the module alone. One that throws fails the
 * build, naming the extension.
 *
 * @param module - The module, with its text as it is written in its file.
 * @param context - What reads the module, and reports a problem.
 */
export type ExtensionModuleCheckFunction = (module: ExtensionModule, context: ExtensionModuleCheckContext) => void;
