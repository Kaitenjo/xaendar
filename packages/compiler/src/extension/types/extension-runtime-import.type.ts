/**
 * The helpers of a module the generated code of an extension names, imported by the module of every template holding one
 * of its nodes: `import { _plural } from '@xaendar/i18n/runtime';`.
 */
export type ExtensionRuntimeImport = {
  /**
   * The module the helpers are imported from.
   */
  module: string;
  /**
   * The names of the helpers.
   */
  names: readonly string[];
  /**
   * The kinds of the nodes that need the helpers: the module is imported only by a template holding a node of one of
   * them. Every node of the extension when left out.
   */
  kinds?: readonly string[];
};
