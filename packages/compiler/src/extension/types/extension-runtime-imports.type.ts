import type { ExtensionRuntimeImport } from './extension-runtime-import.type';

/**
 * The helpers the code of an extension names, for the code of the browser and the one of the server.
 */
export type ExtensionRuntimeImports = {
  /**
   * What the code of the browser imports.
   */
  client?: readonly ExtensionRuntimeImport[];
  /**
   * What the code of the server imports.
   */
  server?: readonly ExtensionRuntimeImport[];
};
