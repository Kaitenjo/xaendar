/**
 * An element enclosing another one in a template, whatever blocks are between them, with the elements enclosing it: what
 * `checkNesting` looks at to tell whether the browser keeps an element where it is written.
 */
export type NestingAncestor = {
  /**
   * The name of the element.
   */
  tagName: string;
  /**
   * The element enclosing it, `undefined` when it is at the top of the template or its place is not known.
   */
  parent: NestingAncestor | undefined;
};
