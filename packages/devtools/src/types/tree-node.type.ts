/**
 * An element of the application the panel shows in its tree.
 */
export type TreeNode = {
  /**
   * What identifies the element, the same as long as the page lives.
   */
  readonly id: number;
  /**
   * How many elements of the tree hold it.
   */
  readonly depth: number;
  /**
   * Its tag name.
   */
  readonly name: string;
  /**
   * Whether it is a component of Xaendar, another custom element, or an element with directives.
   */
  readonly kind: 'component' | 'custom' | 'element';
  /**
   * The state of a component: `hydrating` while it waits to adopt the HTML of the server.
   */
  readonly state?: string;
  /**
   * The names of its directives.
   */
  readonly directives: readonly string[];
};
