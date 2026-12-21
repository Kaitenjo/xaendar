import type { ExtensionModuleMap } from '@xaendar/compiler';

/**
 * What the compiler extensions made of a module (see `transformModules`).
 */
export type ModuleTransformResult = {
  /**
   * The new code.
   */
  readonly code: string;
  /**
   * What maps the new code to the code the module was given.
   */
  readonly map: ExtensionModuleMap;
};
