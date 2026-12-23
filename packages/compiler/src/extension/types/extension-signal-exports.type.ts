/**
 * The exports of a module that make a class member a signal: a member initialised with one of the functions, or typed as one
 * of the types, is read by the templates as the signals of `@xaendar/core/signals` are. At least one of the two lists has a
 * name.
 */
export type ExtensionSignalExports = {
  /**
   * The names of the functions returning a signal (`httpResource`), as the module exports them.
   */
  readonly functions?: readonly string[];
  /**
   * The names of the types of a signal, as the module exports them.
   */
  readonly types?: readonly string[];
};
