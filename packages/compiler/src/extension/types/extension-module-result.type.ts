import type { ExtensionModuleMap } from './extension-module-map.type';

/**
 * What the module transform of an extension returns for a module it changed (see `CompilerExtension.transformModule`).
 */
export type ExtensionModuleResult = {
  /**
   * The new code of the module.
   */
  readonly code: string;
  /**
   * What maps the new code to the one the extension was given, so that the debugger and the errors point at what the project
   * writes. Without it the tool cannot map the module any more: give one whenever the code changes.
   */
  readonly map?: ExtensionModuleMap;
};
