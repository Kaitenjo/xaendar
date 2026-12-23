/**
 * Local names the signal modules are imported under in a file.
 */
export type SignalImportBindings = {
  /**
   * Local names of the named imports of the signal functions and types (`import { signal } from '...'`).
   */
  named: Set<string>;
  /**
   * Local names of the namespace imports (`import * as signals from '...'`), with the signal functions and types of the
   * module of each.
   */
  namespaces: Map<string, ReadonlySet<string>>;
}
