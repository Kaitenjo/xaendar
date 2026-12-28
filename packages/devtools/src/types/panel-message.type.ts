/**
 * The place of a value under the element selected: the index of its owner (0 for the component, then its directives) or
 * `providers` with the level and the provider, then a name per member.
 */
export type ValuePath = readonly string[];

/**
 * A message of the panel to the agent, which runs in the page.
 */
export type PanelMessage =
  /**
   * The panel opened: the agent sends all it shows.
   */
  | { readonly type: 'connect' }
  /**
   * The panel closed.
   */
  | { readonly type: 'disconnect' }
  /**
   * The user asks to close the panel of the page.
   */
  | { readonly type: 'close' }
  /**
   * Selects an element of the tree.
   */
  | { readonly type: 'select', readonly id: number }
  /**
   * Shows where an element of the tree is, `undefined` for none.
   */
  | { readonly type: 'highlight', readonly id: number | undefined }
  /**
   * Lets the user choose an element in the page, or stops.
   */
  | { readonly type: 'pick', readonly active: boolean }
  /**
   * Shows or hides the members of a value.
   */
  | { readonly type: 'expand', readonly path: ValuePath, readonly open: boolean }
  /**
   * Writes a signal: its new value as JSON, `undefined` when left out.
   */
  | { readonly type: 'write', readonly path: ValuePath, readonly json?: string }
  /**
   * Logs a value in the console, or the element itself for an empty path.
   */
  | { readonly type: 'log', readonly path: ValuePath }
  /**
   * Records the updates, or stops.
   */
  | { readonly type: 'record', readonly active: boolean };
