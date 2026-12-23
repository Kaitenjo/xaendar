import type { ExtensionSignalExports } from './extension-signal-exports.type';

/**
 * A module whose exports make a class member a signal (see `CompilerExtension.signalModules`).
 */
export type ExtensionSignalModule = ExtensionSignalExports & {
  /**
   * The name of the module, as the code imports it (`@xaendar/http`).
   */
  readonly module: string;
};
